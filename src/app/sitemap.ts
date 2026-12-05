import type { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/codex', '/support', '/privacy', '/terms'].map(path => ({
    url: `https://b4u.chat${path}`,
  }))
}
