import { fileURLToPath } from 'node:url'

/** @type { import('@storybook/nextjs-vite').StorybookConfig } */
const config = {
  stories: ['../stories/**/*.stories.@(js|jsx)'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-vitest'],
  framework: {
    name: '@storybook/nextjs-vite',
    options: {
      // The application config imports server-side modules relative to the root.
      // Load a local Next config in the isolated Storybook package instead.
      nextConfigPath: fileURLToPath(new URL('../next.config.mjs', import.meta.url)),
    },
  },
  core: {
    disableTelemetry: true,
  },
}

export default config
