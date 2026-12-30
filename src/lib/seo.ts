import type { Article, Reporter } from '../types/news';

interface SEOParams {
  title: string;
  description: string;
  canonical?: string;
  image?: string;
  type?: 'website' | 'article' | 'profile';
  publishedTime?: string;
  modifiedTime?: string;
  authorName?: string;
  section?: string;
  keywords?: string;
  jsonLd?: Record<string, unknown>[];
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function applySEO(params: SEOParams) {
  const origin = window.location.origin;
  const fullUrl = params.canonical || `${origin}${window.location.pathname}`;
  const imageUrl = params.image
    ? params.image.startsWith('http')
      ? params.image
      : `${origin}${params.image}`
    : `${origin}/pwa-512x512.png`;

  document.title = params.title;
  upsertCanonical(fullUrl);

  upsertMeta('name', 'description', params.description);
  if (params.keywords) {
    upsertMeta('name', 'keywords', params.keywords);
  }

  upsertMeta('property', 'og:type', params.type || 'website');
  upsertMeta('property', 'og:site_name', 'BHARAT STATE');
  upsertMeta('property', 'og:title', params.title);
  upsertMeta('property', 'og:description', params.description);
  upsertMeta('property', 'og:url', fullUrl);
  upsertMeta('property', 'og:image', imageUrl);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', params.title);
  upsertMeta('name', 'twitter:description', params.description);
  upsertMeta('name', 'twitter:image', imageUrl);

  if (params.type === 'article') {
    if (params.publishedTime) upsertMeta('property', 'article:published_time', params.publishedTime);
    if (params.modifiedTime) upsertMeta('property', 'article:modified_time', params.modifiedTime);
    if (params.section) upsertMeta('property', 'article:section', params.section);
  }

  // Replace dynamic JSON-LD blocks cleanly
  document.head.querySelectorAll('script[data-bs-jsonld="true"]').forEach((n) => n.remove());
  if (params.jsonLd && params.jsonLd.length > 0) {
    for (const schema of params.jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-bs-jsonld', 'true');
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    }
  }
}

export function buildArticleSchemas(
  article: Article,
  categoryName: string,
  reporter?: Reporter | null,
  categorySlug?: string
): Record<string, unknown>[] {
  const origin = window.location.origin;
  const articleUrl = article.canonicalUrl || `${origin}/news/${article.slug}`;
  const resolvedCategorySlug = categorySlug || article.primaryCategoryId;
  const imgUrl = article.featuredImage
    ? article.featuredImage.startsWith('http')
      ? article.featuredImage
      : `${origin}${article.featuredImage}`
    : `${origin}/pwa-512x512.png`;

  const publishedIso = article.publishedAt?.toDate?.().toISOString() || article.createdAt?.toDate?.().toISOString() || new Date().toISOString();
  const modifiedIso = article.updatedAt?.toDate?.().toISOString() || publishedIso;

  const newsArticleSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': articleUrl,
    },
    headline: article.seoTitle || article.title,
    description: article.seoDescription || article.excerpt,
    image: [imgUrl],
    datePublished: publishedIso,
    dateModified: modifiedIso,
    inLanguage: 'hi-IN',
    articleSection: categoryName,
    author: {
      '@type': 'Person',
      name: reporter?.name || article.reporterName || 'भारत स्टेट डेस्क',
      url: reporter ? `${origin}/reporter/${reporter.slug}` : `${origin}/`,
    },
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: 'BHARAT STATE',
      url: 'https://www.bharatstate.com',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/pwa-512x512.png`,
      },
    },
  };

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'होम', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: categoryName, item: `${origin}/category/${resolvedCategorySlug}` },
      { '@type': 'ListItem', position: 3, name: article.title, item: articleUrl },
    ],
  };

  return [newsArticleSchema, breadcrumbSchema];
}

export async function syncArticlesToSitemap(articles: Article[], idToken?: string): Promise<void> {
  if (!idToken) return;
  try {
    const published = articles
      .filter((a) => a.status === 'published')
      .map((a) => ({
        slug: a.slug,
        title: a.title,
        publishedAt: a.publishedAt?.toDate?.().toISOString() || new Date().toISOString(),
        updatedAt: a.updatedAt?.toDate?.().toISOString() || new Date().toISOString(),
      }));
    await fetch('/api/seo/sitemap-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ articles: published }),
    });
  } catch {
    // Non-critical background sync (silently skipped on static Firebase Hosting)
  }
}
