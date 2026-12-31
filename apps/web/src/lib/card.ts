/** One listing as a card shows it. Made on the server: browsers get no formatting code. */
export interface Card {
  id: string;
  href: string;
  title: string;
  price: string;
  place: string;
  /** "2 hours ago" */
  age: string;
  publishedAt: string;
  image: string | null;
  /** A tiny blurred picture as a data URL. */
  placeholder: string | null;
}

export interface CardPage {
  cards: Card[];
  nextCursor: string | null;
}
