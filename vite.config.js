import adapter from "@sveltejs/adapter-vercel";
import { sveltekit } from "@sveltejs/kit/vite";

// Windows without Developer Mode aborts the build with EPERM when Vite tries to symlink the
// bundled config; forcing junctions sidesteps the privilege. See vite.dev troubleshooting.
if (process.platform === "win32") {
  process.env.VITE_CJS_IGNORE_WARNING ||= "true";
  process.env.USE_WINDOWS_JUNCTION = "true";
}

const config = {
  plugins: [
    sveltekit({
      adapter: adapter(),
    }),
  ],
};

export default config;
