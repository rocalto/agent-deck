/** Up to this many items fit on a page with no "more" key. */
const FULL_PAGE = 9;
/** Items per page when a "more" key takes the ninth slot. */
const PAGED = 8;

/** Items for page `page` (0-based, wraps). Up to nine fit on one page; otherwise eight per page and `more` is true. */
export function pageOf<T>(items: T[], page: number): { items: T[]; more: boolean; pages: number } {
	if (items.length <= FULL_PAGE) return { items: [...items], more: false, pages: 1 };
	const pages = Math.ceil(items.length / PAGED);
	const p = ((page % pages) + pages) % pages;
	return { items: items.slice(p * PAGED, (p + 1) * PAGED), more: true, pages };
}
