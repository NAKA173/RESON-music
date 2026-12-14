import createNextIntlPlugin from 'next-intl/plugin'

// Storybook runs from this independent package, not from the application root.
// HTTP headers remain the responsibility of the actual Next.js server.
const withNextIntl = createNextIntlPlugin('../i18n/request.ts')

export default withNextIntl({
  poweredByHeader: false,
  serverExternalPackages: ['stripe'],
})
