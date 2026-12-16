import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, createServer } from "vite";
import { describe, expect, it } from "vitest";
import { minifyHtml2 } from "../src/index";

describe("minifyHtml2 with html-minifier", () => {
	it("minifies the final HTML in production builds but not during development", async () => {
		const root = await mkdtemp(join(tmpdir(), "vite-minify-html-minifier-"));
		const html = `<!doctype html>
<html><head><style>body { color: red; }</style></head>
<body><!-- remove me --><input disabled="disabled" title="hello world" class="">
<script type="importmap">{ "imports": { "app": "/app.js" } }</script>
<script>function greet() { console.log("hello"); }</script></body></html>`;
		try {
			await writeFile(join(root, "index.html"), html);
			const plugin = minifyHtml2();
			expect(plugin.apply).toBe("build");
			expect(plugin.transformIndexHtml).toMatchObject({ order: "post" });

			const server = await createServer({
				root,
				configFile: false,
				plugins: [plugin],
				server: { middlewareMode: true }
			});
			try {
				const devHtml = await server.transformIndexHtml("/", html);
				expect(devHtml).toContain("<!-- remove me -->");
			} finally {
				await server.close();
			}

			await build({
				root,
				configFile: false,
				logLevel: "silent",
				plugins: [
					{
						name: "add-comment",
						transformIndexHtml: (source) => source.replace("</body>", "<!-- added --></body>")
					},
					plugin
				]
			});
			const output = await readFile(join(root, "dist/index.html"), "utf8");
			expect(output).not.toContain("<!--");
			expect(output).toContain('<input disabled title="hello world">');
			expect(output).toContain("body{color:red}");
			expect(output).toContain('{"imports":{"app":"/app.js"}}');
			expect(output).toContain('function greet(){console.log("hello")}');

			await writeFile(join(root, "index.html"), "<script>function broken( {</script>");
			await expect(
				build({ root, configFile: false, logLevel: "silent", plugins: [minifyHtml2()] })
			).rejects.toThrow();
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});
});
