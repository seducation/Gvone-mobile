export interface FetchedRssItem {
  guid: string;
  title: string;
  link: string;
  summary: string;
  imageUrl?: string;
  pubDate?: string;
}

export interface FetchedRssFeed {
  feedTitle: string;
  feedUrl: string;
  items: FetchedRssItem[];
}

export async function fetchRssFeed(rawUrl: string): Promise<FetchedRssFeed> {
  const url = rawUrl.trim();
  if (!/^https?:\/\/.+/i.test(url)) {
    throw new Error('Enter a valid http:// or https:// RSS feed URL.');
  }

  const res = await fetch('/api/rss/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Could not fetch RSS feed.');
  }

  return {
    feedTitle: String(data.feedTitle || 'RSS Feed'),
    feedUrl: String(data.feedUrl || url),
    items: Array.isArray(data.items) ? data.items : [],
  };
}
