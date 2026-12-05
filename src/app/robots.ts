import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/auth/', '/connect/', '/join/'],
    },
    sitemap: 'https://b4u.chat/sitemap.xml',
  }
}
