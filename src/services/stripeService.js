/**
 * stripeService.js
 * Calls the Firebase Cloud Function to create a Stripe Checkout session.
 * The Cloud Function returns a hosted Stripe URL — the user is redirected there.
 * After payment, Stripe calls our webhook which confirms the booking and
 * writes the commission split. The frontend handles nothing else.
 */

const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL || '';

/**
 * Initiates a real Stripe payment for a booking.
 * @param {string} bookingId  Firestore booking doc ID
 * @param {number} amount     Amount in cents
 * @param {string} email      Customer email
 */
export async function initiatePayment(bookingId, amount, email) {
  if (!FUNCTIONS_URL) {
    console.warn('[Stripe] VITE_FUNCTIONS_URL not set — cannot process real payments.');
    throw new Error('Payment system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/createCheckoutSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookingId, amount, email }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Payment request failed (${response.status})`);
  }

  const data = await response.json();

  if (data.url) {
    // Redirect user to Stripe-hosted checkout page
    window.location.href = data.url;
    return { redirecting: true };
  }

  throw new Error('No checkout URL returned from payment service.');
}

/**
 * Initiates a Stripe subscription checkout for a monthly plan.
 * @param {string} expertId   Expert's Firestore uid
 * @param {string} title      Subscription name shown in Stripe checkout
 * @param {number} amount     Monthly amount in cents
 * @param {string} email      Customer email
 * @param {string|null} buyerId  Firestore uid of the buyer, so the webhook can look up their referral/affiliate status
 * @param {string|null} couponCode  Coupon entered at checkout (expert handle or affiliate code)
 * @param {string} billingInterval  'month' | 'year' — how often the plan recurs (default 'month')
 * @param {string|null} contactNumber  Buyer's phone number, delivered to the expert so they can reach the new subscriber
 */
export async function initiateSubscriptionPayment(expertId, title, amount, email, buyerId, couponCode, billingInterval = 'month', contactNumber = null) {
  if (!FUNCTIONS_URL) {
    throw new Error('Payment system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/createCheckoutSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      saleType: 'subscription',
      expertId, title, amount, email,
      buyerId: buyerId || null,
      couponCode: couponCode || null,
      billingInterval: billingInterval === 'year' ? 'year' : 'month',
      contactNumber: contactNumber || null,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Payment request failed (${response.status})`);
  }

  const data = await response.json();
  if (data.url) {
    window.location.href = data.url;
    return { redirecting: true };
  }

  throw new Error('No checkout URL returned from payment service.');
}

/**
 * Grants access to a zero-priced product/book/custom offering without a Stripe
 * checkout — records the purchase directly and emails the delivery link.
 * @param {string} expertId   Expert's Firestore uid
 * @param {string} title      Item name
 * @param {string} email      Buyer email
 * @param {string|null} deliveryLink  Link emailed to the buyer, if any
 * @param {string|null} buyerId       Firestore uid of the buyer
 * @param {string|null} bookRef       For a book whose PDF is hosted here: its
 *                                    `{expertId}__{slug}` ref. The function
 *                                    emails a link back into mindGigs rather
 *                                    than a link to the file, which stays private.
 */
export async function confirmFreeProduct(expertId, title, email, deliveryLink, buyerId, bookRef) {
  if (!FUNCTIONS_URL) {
    throw new Error('Payment system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/confirmFreeSale`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expertId, title, email, deliveryLink: deliveryLink || null, buyerId: buyerId || null, bookRef: bookRef || null }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Request failed (${response.status})`);
  }

  return response.json();
}

/**
 * Initiates a one-time Stripe checkout for a digital product purchase.
 * @param {string} expertId   Expert's Firestore uid
 * @param {string} title      Product name shown in Stripe checkout
 * @param {number} amount     Price in cents
 * @param {string} email      Customer email
 * @param {string|null} deliveryLink  Link emailed to the buyer after purchase (books/digital products)
 * @param {string|null} buyerId       Firestore uid of the buyer, so the purchase can be tied to their account and the webhook can look up their referral/affiliate status
 * @param {string|null} couponCode    Coupon entered at checkout (expert handle or affiliate code)
 * @param {string|null} bookRef       For a book whose PDF is hosted here: its
 *                                    `{expertId}__{slug}` ref, which sends the
 *                                    buyer back to their download after paying
 *                                    instead of to the landing page
 * @param {boolean} requiresBooking   For a consultation: after payment Stripe
 *                                    returns the buyer to the expert's calendar
 *                                    (?consult=1) to schedule the call, instead
 *                                    of to the plain success page.
 */
export async function initiateProductPayment(expertId, title, amount, email, deliveryLink, buyerId, couponCode, bookRef, requiresBooking = false) {
  if (!FUNCTIONS_URL) {
    throw new Error('Payment system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/createCheckoutSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saleType: 'product', expertId, title, amount, email, deliveryLink: deliveryLink || null, buyerId: buyerId || null, couponCode: couponCode || null, bookRef: bookRef || null, requiresBooking: requiresBooking ? 1 : 0 }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Payment request failed (${response.status})`);
  }

  const data = await response.json();
  if (data.url) {
    window.location.href = data.url;
    return { redirecting: true };
  }

  throw new Error('No checkout URL returned from payment service.');
}

/**
 * Starts a custom offering's installment plan.
 *
 * Unlike every other call in this file the buyer has already accepted a written
 * agreement by this point, so the accepted TEXT travels with the request: the
 * offering can be edited between the buyer reading it and the webhook landing,
 * and what gets stored against the plan has to be what they actually agreed to.
 *
 * What does NOT travel is the schedule. The server recomputes it from the
 * offering with the same shared module the browser used, and refuses the
 * checkout if the deposit it derives doesn't match the one quoted here — so a
 * tampered request cannot buy a £2,000 programme on a £5 deposit.
 *
 * Redirects to Stripe on success, exactly like the others.
 */
export async function initiateInstallmentPlan({
  expertId, title, amount, email, buyerId, buyerName,
  installmentCount, acceptedAt, scheduleStartedAt,
  agreementVersion, agreementText, depositCents,
}) {
  if (!FUNCTIONS_URL) {
    throw new Error('Payment system is not configured. Please contact support.');
  }

  const response = await fetch(`${FUNCTIONS_URL}/createCheckoutSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      saleType: 'installment',
      expertId,
      title,
      amount,
      email,
      buyerId: buyerId || null,
      buyerName: buyerName || null,
      installmentCount,
      acceptedAt,
      scheduleStartedAt,
      agreementVersion,
      agreementText,
      depositCents,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Payment request failed (${response.status})`);
  }

  const data = await response.json();
  if (data.url) {
    window.location.href = data.url;
    return { redirecting: true };
  }

  throw new Error('No checkout URL returned from payment service.');
}
