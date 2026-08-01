// Buy Now, Buy on Amazon and the expert's own custom button are independently
// optional purchase options for a book. Existing books saved before this became
// separate toggles only have the old single `cta` field ('Buy Now' | 'Buy on
// Amazon') — this infers sensible defaults from it so pre-existing listings keep
// working until the expert re-saves them from the editor (which writes the
// explicit fields).
export function getBookPurchaseFlags(book) {
  if (!book) return { buyNow: false, amazon: false, custom: false };
  const buyNow = book.buyNowEnabled ?? (book.cta !== 'Buy on Amazon');
  const amazon = book.amazonEnabled ?? (book.cta === 'Buy on Amazon' && !!book.link);
  const custom = !!book.customEnabled && !!book.customLink;
  return { buyNow, amazon, custom };
}

// The custom button is only as useful as its label, but a book saved with the
// toggle on and the label blank shouldn't render an unlabelled button.
export function getBookCustomLabel(book) {
  return String(book?.customLabel || '').trim() || 'Buy Book';
}
