/* ═══════════════════════════════════════════════════════
   ShopNest — app.js
   Features: search fix, promo codes, Stripe payment,
             sample product seeding, wishlist, orders
   ═══════════════════════════════════════════════════════ */

const API = 'http://localhost:8000';

// ── Stripe Setup ──────────────────────────────────────
// Replace with your actual Stripe publishable key:
// https://dashboard.stripe.com/apikeys
const STRIPE_PK = 'pk_test_51ABC123ReplaceWithYourActualStripePublishableKey';
let stripe = null;
let stripeCardElement = null;

function initStripe() {
  try {
    stripe = Stripe(STRIPE_PK);
    const elements = stripe.elements({
      fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap' }]
    });
    stripeCardElement = elements.create('card', {
      style: {
        base: {
          fontFamily: 'Inter, sans-serif',
          fontSize:   '15px',
          color:      '#0F172A',
          '::placeholder': { color: '#94A3B8' },
        },
        invalid: { color: '#DC2626' }
      },
      hidePostalCode: true,
    });
    stripeCardElement.mount('#stripe-card-element');
    stripeCardElement.on('change', e => {
      document.getElementById('stripe-card-error').textContent = e.error ? e.error.message : '';
    });
  } catch (err) {
    // Stripe not available / wrong key — fall back to simulation mode
    console.warn('Stripe init failed, using simulation mode:', err.message);
    document.getElementById('stripe-card-element').innerHTML =
      `<div style="padding:0.5rem;color:#64748B;font-size:0.82rem">
        ⚠️ Stripe not configured. Payment will be simulated.
        <br/>To enable real payments, add your Stripe publishable key in app.js.
       </div>`;
  }
}

// ── Promo Codes ───────────────────────────────────────
const PROMO_CODES = {
  WELCOME20:  { type: 'percent', value: 20, min: 0,    label: '20% off',      desc: 'Welcome discount' },
  SAVE10:     { type: 'percent', value: 10, min: 999,  label: '10% off',      desc: 'Sitewide sale' },
  FLAT150:    { type: 'flat',    value: 150, min: 1499, label: '₹150 off',    desc: 'Flat discount' },
  SHOPNEST50: { type: 'percent', value: 50, min: 4999, label: '50% off',      desc: 'Mega sale' },
  NEWUSER30:  { type: 'percent', value: 30, min: 0,    label: '30% off',      desc: 'New user offer' },
};

// ── App State ─────────────────────────────────────────
const state = {
  user:       null,
  cart:       [],
  wishlist:   new Set(),
  products:   [],
  filtered:   [],
  activeCategory: 'all',
  activeSort: 'default',
  searchQuery: '',
  promo:      null,   // { code, type, value, label }
  discount:   0,
};

// ═══════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════
function initApp() {
  setupSearch();
  loadProducts();
  checkHealth();
  initStripe();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

// ── Search — instant search across all products ─────────
function setupSearch() {
  const input = document.getElementById('search-input');
  const btn   = document.getElementById('search-btn');
  if (!input || !btn) return;

  input.addEventListener('input', () => handleSearch(input.value));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') handleSearch(input.value); });
  btn.addEventListener('click', () => handleSearch(input.value));
}

function handleSearch(val) {
  const q = (val || '').trim();
  state.searchQuery = q;

  // When searching, search across all products (reset active category filter)
  if (q) {
    state.activeCategory = 'all';
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    const allBtn = document.querySelector('.cat-btn[data-cat="all"]');
    if (allBtn) allBtn.classList.add('active');
    const heading = document.getElementById('products-heading');
    if (heading) heading.textContent = 'All Products';
    activatePage('home');
  }

  applyFilters();

  // Update search results bar
  const bar = document.getElementById('search-results-bar');
  if (!bar) return;
  if (q) {
    bar.style.display = 'flex';
    bar.innerHTML = `🔍 <strong>${state.filtered.length}</strong> result${state.filtered.length !== 1 ? 's' : ''} for "<em>${esc(q)}</em>"
      <button class="search-clear-btn" onclick="clearSearch()">✕ Clear Search</button>`;
  } else {
    bar.style.display = 'none';
  }
}

function clearSearch() {
  state.searchQuery = '';
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  const bar = document.getElementById('search-results-bar');
  if (bar) bar.style.display = 'none';
  applyFilters();
}

// ── Page Navigation ──────────────────────────────────
function showPage(name) {
  activatePage(name);
  if (name === 'orders')   loadOrders();
  if (name === 'wishlist') renderWishlistPage();
  if (name === 'admin')    checkHealth();
}

function activatePage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById(`page-${name}`);
  if (page) page.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.cat-btn[data-cat="${name === 'home' ? 'all' : name}"]`);
  if (btn) btn.classList.add('active');
}

// ── Toast ─────────────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => { el.style.animation = 'toastOut 0.3s ease forwards'; setTimeout(() => el.remove(), 300); }, 3200);
}

// ═══════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════
function toggleAuthModal() {
  if (state.user) {
    state.user = null;
    updateUserNav();
    toast('Logged out successfully', 'info');
    return;
  }
  document.getElementById('auth-backdrop').classList.add('open');
}
function closeAuthModal(e) {
  if (e.target.id === 'auth-backdrop') document.getElementById('auth-backdrop').classList.remove('open');
}
function closeAuthModalDirect() {
  document.getElementById('auth-backdrop').classList.remove('open');
}
function switchAuthTab(tab) {
  document.getElementById('form-login').style.display    = tab === 'login' ? 'block' : 'none';
  document.getElementById('form-register').style.display = tab === 'register' ? 'block' : 'none';
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
}

async function doRegister() {
  const name = document.getElementById('r-name').value.trim();
  const email = document.getElementById('r-email').value.trim();
  const pass  = document.getElementById('r-pass').value;
  if (!email || !pass) return toast('Please fill all required fields', 'error');
  if (pass.length < 6)  return toast('Password must be at least 6 characters', 'warning');
  const btn = document.getElementById('btn-register');
  btn.disabled = true; btn.textContent = 'Creating account…';
  try {
    const res  = await fetch(`${API}/users`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email, password: pass, full_name: name || null }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Registration failed');
    toast('Account created! Please login.', 'success');
    switchAuthTab('login');
    document.getElementById('l-email').value = email;
  } catch (e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; btn.textContent = 'Create My Account →'; }
}

async function doLogin() {
  const email = document.getElementById('l-email').value.trim();
  const pass  = document.getElementById('l-pass').value;
  if (!email || !pass) return toast('Please enter your email and password', 'error');
  const btn = document.getElementById('btn-login');
  btn.disabled = true; btn.textContent = 'Logging in…';
  try {
    const tokenRes  = await fetch(`${API}/token?email=${encodeURIComponent(email)}&password=${encodeURIComponent(pass)}`, { method: 'POST' });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok) throw new Error(tokenData.detail || 'Invalid credentials');

    const verifyRes  = await fetch(`${API}/verify`, { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok) throw new Error('Token verification failed');

    const userRes  = await fetch(`${API}/users/${verifyData.user_id}`);
    const userData = await userRes.json();
    state.user = { ...userData, token: tokenData.access_token };
    updateUserNav();
    closeAuthModalDirect();
    toast(`Welcome back, ${state.user.full_name || state.user.email.split('@')[0]}! 👋`, 'success');
    // Pre-fill payment email
    const payEmail = document.getElementById('pay-email');
    if (payEmail) payEmail.value = state.user.email;
    const payName = document.getElementById('pay-name');
    if (payName && state.user.full_name) payName.value = state.user.full_name;
  } catch (e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; btn.textContent = 'Login Securely →'; }
}

function updateUserNav() {
  const label = document.getElementById('user-nav-label');
  if (state.user) {
    label.textContent = state.user.full_name || state.user.email.split('@')[0];
  } else {
    label.textContent = 'Account & Orders';
  }
}

// ═══════════════════════════════════════════
// PRODUCTS
// ═══════════════════════════════════════════
async function loadProducts() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;
  grid.innerHTML = `<div class="grid-loading"><div class="sk-grid">
    ${Array(6).fill('<div class="sk-card"></div>').join('')}
  </div></div>`;
  try {
    const res = await fetch(`${API}/products`);
    if (!res.ok) throw new Error('Server error');
    state.products = await res.json();
    state.filtered = [...state.products];
    applyFilters();
  } catch {
    grid.innerHTML = `<div class="empty-page" style="grid-column:1/-1">
      <div class="icon">⚠️</div>
      <h3>Cannot connect to backend</h3>
      <p>Make sure docker compose is running and try again.</p>
      <button class="btn-cta" onclick="loadProducts()">Retry</button>
    </div>`;
  }
}

function filterCategory(cat) {
  state.activeCategory = cat;
  state.searchQuery = '';
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  const bar = document.getElementById('search-results-bar');
  if (bar) bar.style.display = 'none';

  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.cat-btn[data-cat="${cat}"]`);
  if (btn) btn.classList.add('active');

  const heading = document.getElementById('products-heading');
  if (heading) heading.textContent = cat === 'all' ? 'All Products' : cat;

  activatePage('home');
  applyFilters();
  document.getElementById('products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function sortProducts(val) {
  state.activeSort = val;
  applyFilters();
}

function applyFilters() {
  let list = [...state.products];

  // Category
  if (state.activeCategory !== 'all') {
    const targetCat = state.activeCategory === 'Home' ? 'Home & Living' : state.activeCategory;
    list = list.filter(p => {
      const resolvedCat = getCategoryLabel(`${p.name} ${p.description || ''}`);
      return resolvedCat.toLowerCase() === targetCat.toLowerCase();
    });
  }

  // Search
  if (state.searchQuery) {
    const q = state.searchQuery.toLowerCase();
    list = list.filter(p => {
      const name = (p.name || '').toLowerCase();
      const desc = (p.description || '').toLowerCase();
      const cat  = getCategoryLabel(`${p.name} ${p.description || ''}`).toLowerCase();
      return name.includes(q) || desc.includes(q) || cat.includes(q);
    });
  }

  // Sort
  switch (state.activeSort) {
    case 'price-asc':  list.sort((a, b) => a.price - b.price); break;
    case 'price-desc': list.sort((a, b) => b.price - a.price); break;
    case 'name':       list.sort((a, b) => a.name.localeCompare(b.name)); break;
  }

  state.filtered = list;
  renderProducts();
}

function renderProducts() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  if (!state.filtered.length) {
    grid.innerHTML = `<div class="empty-page" style="grid-column:1/-1">
      <div class="icon">🔍</div>
      <h3>No products found</h3>
      <p>Try a different search term or category</p>
      <button class="btn-cta" onclick="clearSearch(); filterCategory('all')">View All Products</button>
    </div>`;
    return;
  }
  grid.innerHTML = state.filtered.map(productCard).join('');
}

// ── Product Card ──────────────────────────────────────
function productCard(p) {
  const wished  = state.wishlist.has(p.id);
  const outOfStock = p.stock === 0;
  const lowStock   = p.stock > 0 && p.stock <= 5;

  const mrp      = Math.round(p.price * (1.2 + Math.abs(hashStr(p.name)) % 20 / 100));
  const discount = Math.round(((mrp - p.price) / mrp) * 100);
  const rating   = (3.8 + Math.abs(hashStr(p.name)) % 12 / 10).toFixed(1);
  const reviews  = 50 + Math.abs(hashStr(p.name + 'r')) % 4950;
  const stars    = '★'.repeat(Math.round(+rating)) + '☆'.repeat(5 - Math.round(+rating));
  const emoji    = getEmoji(p.name);
  const category = getCategoryLabel(`${p.name} ${p.description || ''}`);

  const stockBadge = outOfStock
    ? `<div class="product-stock-badge out-stock">❌ Out of Stock</div>`
    : lowStock
    ? `<div class="product-stock-badge low-stock">⚠️ Only ${p.stock} left!</div>`
    : `<div class="product-stock-badge in-stock">✅ In Stock</div>`;

  return `
  <div class="product-card" id="pc-${p.id}">
    <div class="product-img">
      ${discount > 8 ? `<div class="product-badge">${discount}% OFF</div>` : ''}
      <span>${emoji}</span>
      <button class="product-wishlist ${wished ? 'wished' : ''}" onclick="toggleWishlist('${p.id}',event)">${wished ? '❤️' : '♡'}</button>
    </div>
    <div class="product-body">
      <div class="product-category">${esc(category)}</div>
      <div class="product-name">${esc(p.name)}</div>
      ${p.description ? `<div class="product-desc-sm">${esc(p.description)}</div>` : ''}
      <div class="product-rating">
        <span class="stars">${stars}</span>
        <span class="rating-count">(${reviews.toLocaleString()})</span>
      </div>
      <div class="product-price-row">
        <span class="product-price">₹${fmtPrice(p.price)}</span>
        <span class="product-mrp">₹${fmtPrice(mrp)}</span>
        ${discount > 8 ? `<span class="product-discount">${discount}% off</span>` : ''}
      </div>
      ${stockBadge}
      <div class="product-actions">
        <button class="btn-add-cart" onclick="addToCart('${p.id}',event)" ${outOfStock ? 'disabled' : ''}>
          ${outOfStock ? 'Out of Stock' : '🛒 Add to Cart'}
        </button>
        <button class="btn-wish-sm ${wished ? 'wished' : ''}" onclick="toggleWishlist('${p.id}',event)" title="Wishlist">♡</button>
      </div>
    </div>
  </div>`;
}

// ═══════════════════════════════════════════
// CART
// ═══════════════════════════════════════════
function addToCart(productId, e) {
  if (e) e.stopPropagation();
  const product = state.products.find(p => p.id === productId);
  if (!product) return;
  const existing = state.cart.find(c => c.product.id === productId);
  if (existing) {
    if (existing.qty >= product.stock) return toast('Maximum stock limit reached!', 'warning');
    existing.qty++;
  } else {
    state.cart.push({ product, qty: 1 });
  }
  updateCartBadge();
  toast(`${product.name} added to cart!`, 'success');
}

function removeFromCart(productId) {
  state.cart = state.cart.filter(c => c.product.id !== productId);
  updateCartBadge();
  renderCartDrawer();
  recalcDiscount();
}

function changeQty(productId, delta) {
  const item = state.cart.find(c => c.product.id === productId);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) removeFromCart(productId);
  else { updateCartBadge(); renderCartDrawer(); recalcDiscount(); }
}

function updateCartBadge() {
  const count = state.cart.reduce((s, c) => s + c.qty, 0);
  document.getElementById('cart-count').textContent = count;
  const label = document.getElementById('cart-count-label');
  if (label) label.textContent = count ? `${count} item${count !== 1 ? 's' : ''}` : '';
}

function openCart() {
  renderCartDrawer();
  document.getElementById('cart-drawer').classList.add('open');
  document.getElementById('cart-backdrop').classList.add('open');
}
function closeCart() {
  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('cart-backdrop').classList.remove('open');
}

function renderCartDrawer() {
  const body   = document.getElementById('cart-body');
  const footer = document.getElementById('cart-footer');

  if (!state.cart.length) {
    body.innerHTML = `<div class="empty-cart">
      <div class="empty-cart-icon">🛒</div>
      <p>Your cart is empty</p>
      <button class="btn-cta" onclick="closeCart()">Continue Shopping</button>
    </div>`;
    footer.style.display = 'none';
    return;
  }

  body.innerHTML = state.cart.map(c => `
    <div class="cart-item">
      <div class="cart-item-emoji">${getEmoji(c.product.name)}</div>
      <div class="cart-item-info">
        <div class="cart-item-name">${esc(c.product.name)}</div>
        <div class="cart-item-category">${esc(getCategoryLabel(c.product.name))}</div>
        <div class="cart-item-price">₹${fmtPrice(c.product.price)} each</div>
        <div class="qty-controls">
          <button class="qty-btn" onclick="changeQty('${c.product.id}',-1)">−</button>
          <span class="qty-num">${c.qty}</span>
          <button class="qty-btn" onclick="changeQty('${c.product.id}',1)">+</button>
          <button class="remove-btn" onclick="removeFromCart('${c.product.id}')">Remove</button>
        </div>
      </div>
    </div>`).join('');

  footer.style.display = 'block';
  recalcDiscount();
}

// ═══════════════════════════════════════════
// PROMO CODES
// ═══════════════════════════════════════════
function showPromoCodes() {
  document.getElementById('promo-modal').classList.add('open');
}

function fillPromo(code) {
  document.getElementById('promo-modal').classList.remove('open');
  const input = document.getElementById('promo-input');
  if (input) { input.value = code; applyPromo(); }
}

function applyPromo() {
  const code   = (document.getElementById('promo-input')?.value || '').trim().toUpperCase();
  const status = document.getElementById('promo-status');
  const promo  = PROMO_CODES[code];

  if (!code) { status.innerHTML = `<span class="promo-err">Please enter a promo code</span>`; return; }
  if (!promo) { status.innerHTML = `<span class="promo-err">❌ Invalid code "${code}"</span>`; state.promo = null; recalcDiscount(); return; }

  const subtotal = state.cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  if (subtotal < promo.min) {
    status.innerHTML = `<span class="promo-err">❌ Min order ₹${fmtPrice(promo.min)} required for this code</span>`;
    state.promo = null; recalcDiscount(); return;
  }

  state.promo = { code, ...promo };
  status.innerHTML = `<span class="promo-ok">✅ Code applied! ${promo.label} — ${promo.desc}</span>`;
  recalcDiscount();
  toast(`Promo code ${code} applied! ${promo.label}`, 'success');
}

function recalcDiscount() {
  const subtotal = state.cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  let discount = 0;

  if (state.promo) {
    if (state.promo.type === 'percent') discount = Math.round(subtotal * state.promo.value / 100);
    else if (state.promo.type === 'flat') discount = Math.min(state.promo.value, subtotal);
  }

  state.discount = discount;
  const total = Math.max(0, subtotal - discount);

  // Update cart UI
  const subEl  = document.getElementById('cart-subtotal');
  const totEl  = document.getElementById('cart-total');
  const dRow   = document.getElementById('discount-row');
  const dVal   = document.getElementById('discount-val');
  const dCode  = document.getElementById('promo-applied-code');

  if (subEl) subEl.textContent = `₹${fmtPrice(subtotal)}`;
  if (totEl) totEl.textContent = `₹${fmtPrice(total)}`;
  if (dRow)  dRow.style.display = discount > 0 ? 'flex' : 'none';
  if (dVal)  dVal.textContent   = `-₹${fmtPrice(discount)}`;
  if (dCode) dCode.textContent  = state.promo?.code || '';
}

// ═══════════════════════════════════════════
// PAYMENT MODAL (STRIPE)
// ═══════════════════════════════════════════
function openPaymentModal() {
  if (!state.cart.length) return toast('Your cart is empty', 'error');

  const subtotal = state.cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  const total    = Math.max(0, subtotal - state.discount);

  // Fill order summary
  document.getElementById('payment-order-items').innerHTML = state.cart.map(c => `
    <div class="pay-item">
      <div>
        <div class="pay-item-name">${getEmoji(c.product.name)} ${esc(c.product.name)}</div>
        <div class="pay-item-qty">Qty: ${c.qty}</div>
      </div>
      <div class="pay-item-price">₹${fmtPrice(c.product.price * c.qty)}</div>
    </div>`).join('');

  let totalsHtml = `<div class="pay-total-row"><span>Subtotal</span><span>₹${fmtPrice(subtotal)}</span></div>`;
  if (state.discount > 0) {
    totalsHtml += `<div class="pay-total-row pay-discount-row"><span>Discount (${state.promo?.code})</span><span>-₹${fmtPrice(state.discount)}</span></div>`;
  }
  totalsHtml += `<div class="pay-total-row"><span>Delivery</span><span>FREE</span></div>`;
  totalsHtml += `<div class="pay-total-row grand"><span>Total</span><span>₹${fmtPrice(total)}</span></div>`;
  document.getElementById('payment-totals').innerHTML = totalsHtml;

  // Update pay button amount
  document.getElementById('pay-amount-label').textContent = `₹${fmtPrice(total)}`;

  // Pre-fill details if user is logged in
  if (state.user) {
    const payEmail = document.getElementById('pay-email');
    const payName  = document.getElementById('pay-name');
    if (payEmail && !payEmail.value) payEmail.value = state.user.email;
    if (payName  && !payName.value && state.user.full_name) payName.value = state.user.full_name;
  }

  closeCart();
  document.getElementById('payment-modal').classList.add('open');
}

function closePaymentModal() {
  document.getElementById('payment-modal').classList.remove('open');
}

async function processPayment() {
  if (!state.user) {
    closePaymentModal();
    toast('Please login to complete your order', 'info');
    toggleAuthModal();
    return;
  }

  const name  = document.getElementById('pay-name')?.value.trim();
  const email = document.getElementById('pay-email')?.value.trim();
  const phone = document.getElementById('pay-phone')?.value.trim();

  if (!name || !email) return toast('Please fill in your name and email', 'error');

  const btn = document.getElementById('pay-btn');
  btn.disabled = true;
  btn.innerHTML = `<span>⏳ Processing…</span>`;

  try {
    let paymentSuccess = false;

    // Try real Stripe payment
    if (stripe && stripeCardElement) {
      const { paymentMethod, error } = await stripe.createPaymentMethod({
        type: 'card',
        card: stripeCardElement,
        billing_details: { name, email, phone: phone || undefined },
      });

      if (error) {
        document.getElementById('stripe-card-error').textContent = error.message;
        throw new Error(error.message);
      }

      // Payment method created successfully — now place orders
      paymentSuccess = true;
      console.log('Stripe payment method:', paymentMethod.id);
    } else {
      // Simulation mode (no Stripe key configured)
      await new Promise(r => setTimeout(r, 1500)); // simulate processing
      paymentSuccess = true;
    }

    if (paymentSuccess) {
      // Place orders via backend
      const orderIds = [];
      const failedItems = [];

      for (const item of state.cart) {
        try {
          const res = await fetch(`${API}/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: state.user.id, product_id: item.product.id, quantity: item.qty })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.detail || 'Order failed');
          orderIds.push(`Order #${data.id.slice(0, 8).toUpperCase()} — ${item.product.name}`);
        } catch (e) {
          failedItems.push(`${item.product.name}: ${e.message}`);
        }
      }

      if (orderIds.length > 0) {
        // Clear cart
        state.cart = [];
        state.promo = null;
        state.discount = 0;
        updateCartBadge();

        // Clear promo UI
        const promoInput = document.getElementById('promo-input');
        if (promoInput) promoInput.value = '';
        const promoStatus = document.getElementById('promo-status');
        if (promoStatus) promoStatus.innerHTML = '';

        closePaymentModal();
        showSuccessModal(orderIds, failedItems);
        loadProducts(); // refresh stock
      } else {
        throw new Error('All orders failed. Please try again.');
      }
    }
  } catch (e) {
    toast(e.message, 'error');
    btn.disabled = false;
    const total = Math.max(0, state.cart.reduce((s, c) => s + c.product.price * c.qty, 0) - state.discount);
    btn.innerHTML = `<span>🔒 Pay</span><span>₹${fmtPrice(total)}</span>`;
  }
}

function showSuccessModal(orderIds, failedItems) {
  const msgEl = document.getElementById('success-msg');
  const idsEl = document.getElementById('success-order-ids');

  if (msgEl) msgEl.textContent = `Your payment was successful and ${orderIds.length} order${orderIds.length !== 1 ? 's have' : ' has'} been confirmed.`;
  if (idsEl) idsEl.innerHTML = orderIds.map(id => `<div>✅ ${esc(id)}</div>`).join('') +
    (failedItems.length ? failedItems.map(f => `<div style="color:var(--red)">❌ ${esc(f)}</div>`).join('') : '');

  document.getElementById('success-modal').classList.add('open');
}

function closeSuccessModal() {
  document.getElementById('success-modal').classList.remove('open');
}

// ═══════════════════════════════════════════
// WISHLIST
// ═══════════════════════════════════════════
function toggleWishlist(productId, e) {
  if (e) e.stopPropagation();
  if (state.wishlist.has(productId)) {
    state.wishlist.delete(productId);
    toast('Removed from wishlist', 'info');
  } else {
    state.wishlist.add(productId);
    toast('Added to wishlist ❤️', 'success');
  }
  document.getElementById('wish-count').textContent = state.wishlist.size;
  // Update card UI
  const card = document.getElementById(`pc-${productId}`);
  if (card) {
    const wished = state.wishlist.has(productId);
    card.querySelectorAll('.product-wishlist, .btn-wish-sm').forEach(b => {
      b.classList.toggle('wished', wished);
      if (b.classList.contains('product-wishlist')) b.textContent = wished ? '❤️' : '♡';
    });
  }
}

function renderWishlistPage() {
  const grid = document.getElementById('wishlist-grid');
  if (!grid) return;
  const items = state.products.filter(p => state.wishlist.has(p.id));
  if (!items.length) {
    grid.innerHTML = `<div class="empty-page" style="grid-column:1/-1">
      <div class="icon">♡</div>
      <h3>Your wishlist is empty</h3>
      <p>Save items you love to buy them later</p>
      <button class="btn-cta" onclick="showPage('home')">Start Shopping</button>
    </div>`;
    return;
  }
  grid.innerHTML = items.map(productCard).join('');
}

// ═══════════════════════════════════════════
// ORDERS
// ═══════════════════════════════════════════
async function loadOrders() {
  const container = document.getElementById('orders-content');
  if (!container) return;

  if (!state.user) {
    container.innerHTML = `<div class="empty-page">
      <div class="icon">🔐</div><h3>Login to view your orders</h3>
      <p>Sign in to track all your past and current orders</p>
      <button class="btn-cta" onclick="toggleAuthModal()">Login Now</button>
    </div>`;
    return;
  }

  container.innerHTML = `<div style="text-align:center;padding:3rem;color:var(--text-muted)">Loading orders…</div>`;

  try {
    const [ordRes, prodRes] = await Promise.all([fetch(`${API}/orders`), fetch(`${API}/products`)]);
    const allOrders = await ordRes.json();
    const allProds  = await prodRes.json();
    const prodMap   = Object.fromEntries(allProds.map(p => [p.id, p]));
    const myOrders  = allOrders.filter(o => o.user_id === state.user.id).reverse();

    if (!myOrders.length) {
      container.innerHTML = `<div class="empty-page">
        <div class="icon">📭</div><h3>No orders yet</h3>
        <p>Your placed orders will appear here</p>
        <button class="btn-cta" onclick="showPage('home')">Start Shopping</button>
      </div>`;
      return;
    }

    container.innerHTML = `<div class="orders-grid">${myOrders.map(o => {
      const prod   = prodMap[o.product_id];
      const name   = prod ? prod.name : `Product #${o.product_id.slice(0, 8)}`;
      const bdgCls = o.status === 'confirmed' ? 'badge-confirmed' : o.status === 'pending' ? 'badge-pending' : 'badge-failed';
      return `<div class="order-card">
        <div class="order-emoji">${getEmoji(name)}</div>
        <div class="order-info">
          <div class="order-id">Order #${o.id.slice(0, 8).toUpperCase()}</div>
          <div class="order-name">${esc(name)}</div>
          <div class="order-meta">Qty: ${o.quantity} · ${getCategoryLabel(name)}</div>
        </div>
        <div class="order-total">₹${fmtPrice(o.total_price)}</div>
        <span class="order-status-badge ${bdgCls}">${o.status}</span>
      </div>`;
    }).join('')}</div>`;
  } catch {
    container.innerHTML = `<div class="empty-page"><div class="icon">⚠️</div><h3>Could not load orders</h3>
      <button class="btn-cta" onclick="loadOrders()">Retry</button></div>`;
  }
}

// ═══════════════════════════════════════════
// ADMIN
// ═══════════════════════════════════════════
async function addProduct() {
  const name  = document.getElementById('p-name')?.value.trim();
  const desc  = document.getElementById('p-desc')?.value.trim();
  const price = parseFloat(document.getElementById('p-price')?.value);
  const stock = parseInt(document.getElementById('p-stock')?.value);

  if (!name || isNaN(price) || isNaN(stock)) return toast('Name, price and stock are required', 'error');
  if (price < 0 || stock < 0) return toast('Price and stock must be positive', 'warning');

  const btn = document.getElementById('btn-add-product');
  btn.disabled = true; btn.textContent = 'Adding…';
  try {
    const res  = await fetch(`${API}/products`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name, description: desc || null, price, stock }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed');
    toast(`"${name}" added! ✅`, 'success');
    ['p-name','p-desc','p-price','p-stock'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    loadProducts();
  } catch (e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; btn.textContent = 'Add Product to Store'; }
}

// ── Seed Sample Products ──────────────────────────────
const SAMPLE_PRODUCTS = [
  // Electronics
  { name: 'iPhone 15 Pro Max',           description: '6.7" Super Retina XDR, A17 Pro chip, 48MP camera, Titanium build', price: 159900, stock: 25 },
  { name: 'Sony WH-1000XM5 Headphones',  description: 'Industry-leading noise cancellation, 30hr battery, multipoint connect', price: 29990, stock: 40 },
  { name: 'MacBook Air M2',              description: '13.6" Liquid Retina, M2 chip, 8GB RAM, 256GB SSD, 18hr battery', price: 114900, stock: 15 },
  { name: 'Samsung Galaxy S24 Ultra',    description: '6.8" QHD+ Dynamic AMOLED, 200MP camera, S Pen included', price: 129999, stock: 20 },

  // Fashion
  { name: 'Nike Air Max 270 Running Shoes', description: "Men's running shoes, Air unit heel, breathable mesh upper", price: 8995, stock: 45 },
  { name: "Levi's 511 Slim Fit Jeans",   description: "Men's slim fit, dark indigo wash, stretch comfort waistband", price: 3999, stock: 60 },
  { name: 'Zara Floral Wrap Midi Dress', description: "Women's midi dress, floral print, V-neck, tie waist", price: 5999, stock: 30 },
  { name: 'Wildcraft Travel Leather Wallet', description: 'Genuine leather slim bi-fold wallet for men', price: 1499, stock: 55 },

  // Home & Living
  { name: 'IKEA KALLAX Shelf Unit',      description: '4-cube storage organizer, white finish, 77x77cm, easy assembly', price: 7999, stock: 20 },
  { name: 'Instant Pot Duo 7-in-1 Pressure Cooker', description: 'Electric pressure cooker, slow cooker, rice cooker, 6L, 14 programs', price: 8999, stock: 15 },
  { name: 'Philips Smart Air Purifier',  description: 'HEPA 13 filter, removes 99.97% particles, covers 46sqm, WiFi enabled', price: 19999, stock: 20 },
  { name: 'Solimo King Cotton Bedsheet Set', description: '100% premium king size cotton bedsheet with 2 pillow covers', price: 1299, stock: 50 },

  // Beauty
  { name: 'The Ordinary Niacinamide 10% Serum', description: 'Blemish and pore minimising serum, 1% Zinc, brightening formula', price: 699, stock: 150 },
  { name: 'Maybelline Fit Me Matte Lipstick', description: 'Long-lasting hydrating formula, 20+ shades, vitamin E enriched', price: 299, stock: 200 },
  { name: "L'Oreal Paris Total Repair Shampoo", description: 'Total Repair 5 for damaged hair, 650ml family size bottle', price: 449, stock: 120 },
  { name: 'Nivea Soft Moisturizing Cream', description: 'Non-greasy fresh moisturising cream for face, body and hands', price: 349, stock: 100 },

  // Sports
  { name: 'Decathlon Cricket Bat',       description: 'Kashmir willow full size, ideal for hard tennis & leather ball', price: 1299, stock: 40 },
  { name: 'Nike Yoga Mat 4mm',           description: 'Non-slip textured surface, carrying strap, 180x61cm, NBR foam', price: 1499, stock: 65 },
  { name: 'Adidas Training Dumbbell Set', description: 'Hexagonal rubber coated dumbbell set 5kg x 2 for home workouts', price: 2499, stock: 30 },
  { name: 'Cosco Football Size 5',       description: 'Official size 5 stitched TPU football for training and matches', price: 899, stock: 50 },

  // Books
  { name: 'Atomic Habits — James Clear', description: 'Bestselling guide to building good habits and breaking bad ones', price: 449, stock: 300 },
  { name: 'Rich Dad Poor Dad',           description: "Robert Kiyosaki's classic on financial literacy and investing", price: 299, stock: 250 },
  { name: 'The Psychology of Money',     description: 'Timeless lessons on wealth, greed, and happiness by Morgan Housel', price: 399, stock: 180 },
  { name: 'Sapiens: A Brief History of Humankind', description: 'Yuval Noah Harari explores the history of humankind', price: 499, stock: 140 },
];

async function seedProducts() {
  const btn = document.getElementById('btn-seed');
  btn.disabled = true;
  btn.textContent = '⏳ Seeding products…';

  let success = 0;
  let skipped = 0;

  for (const product of SAMPLE_PRODUCTS) {
    try {
      const res = await fetch(`${API}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(product),
      });
      if (res.ok) success++;
      else skipped++;  // might already exist
    } catch {
      skipped++;
    }
    // Update button progress
    btn.textContent = `⏳ Adding ${success + skipped}/${SAMPLE_PRODUCTS.length}…`;
  }

  btn.disabled = false;
  btn.textContent = '🌱 Seed 24 Sample Products';
  toast(`✅ Seeded ${success} products! (${skipped} skipped)`, 'success');
  loadProducts();
}

async function checkHealth() {
  const list = document.getElementById('health-list');
  if (!list) return;
  const services = [
    { name: 'API Gateway',     url: `${API}/health` },
    { name: 'User Service',    url: 'http://localhost:8001/health' },
    { name: 'Product Service', url: 'http://localhost:8002/health' },
    { name: 'Order Service',   url: 'http://localhost:8003/health' },
    { name: 'RabbitMQ UI',     url: 'http://localhost:15672' },
  ];

  list.innerHTML = services.map(s => `
    <div class="health-row" id="hr-${s.name.replace(/ /g,'-')}">
      <span class="health-name">${s.name}</span>
      <span class="health-dot dot-checking"></span>
    </div>`).join('');

  for (const s of services) {
    const row = document.getElementById(`hr-${s.name.replace(/ /g, '-')}`);
    if (!row) continue;
    try {
      await fetch(s.url, { signal: AbortSignal.timeout(3000) });
      row.innerHTML = `<span class="health-name">${s.name}</span>
        <span style="font-size:0.78rem;font-weight:700;color:var(--green)">● Online</span>`;
    } catch {
      row.innerHTML = `<span class="health-name">${s.name}</span>
        <span style="font-size:0.78rem;font-weight:700;color:var(--red)">● Offline</span>`;
    }
  }
}

async function adminLoadOrders() {
  const container = document.getElementById('admin-orders-table');
  container.innerHTML = `<div style="padding:2rem;text-align:center;color:var(--text-muted)">Loading…</div>`;
  try {
    const [ordRes, prodRes] = await Promise.all([fetch(`${API}/orders`), fetch(`${API}/products`)]);
    const orders = await ordRes.json();
    const prods  = await prodRes.json();
    const pMap   = Object.fromEntries(prods.map(p => [p.id, p]));

    if (!orders.length) { container.innerHTML = `<p class="muted-text">No orders yet.</p>`; return; }

    container.innerHTML = `<div class="admin-table-wrap"><table class="admin-table">
      <thead><tr><th>Order ID</th><th>Product</th><th>User</th><th>Qty</th><th>Total</th><th>Status</th></tr></thead>
      <tbody>${orders.map(o => {
        const pn  = pMap[o.product_id]?.name || o.product_id.slice(0, 8);
        const cls = o.status === 'confirmed' ? 'badge-confirmed' : o.status === 'pending' ? 'badge-pending' : 'badge-failed';
        return `<tr>
          <td style="font-family:monospace;font-size:0.75rem;color:var(--text-muted)">${o.id.slice(0,8).toUpperCase()}</td>
          <td style="font-weight:600">${getEmoji(pn)} ${esc(pn)}</td>
          <td style="font-family:monospace;font-size:0.75rem;color:var(--text-muted)">${o.user_id.slice(0,8)}</td>
          <td>${o.quantity}</td>
          <td style="font-weight:700;color:var(--primary)">₹${fmtPrice(o.total_price)}</td>
          <td><span class="order-status-badge ${cls}">${o.status}</span></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`;
  } catch (e) {
    container.innerHTML = `<p style="color:var(--red)">Error: ${e.message}</p>`;
  }
}

// ═══════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════
function fmtPrice(n) {
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function esc(str) {
  return String(str).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]
  );
}

function hashStr(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return h;
}

// Smart emoji lookup
const EMOJI_RULES = [
  [['iphone','samsung','phone','mobile','smartphone','oneplus','pixel','realme','redmi','poco'],  '📱'],
  [['laptop','macbook','notebook','chromebook','computer'],  '💻'],
  [['headphone','earphone','airpod','earbud','buds','audio','wh-','wf-'],  '🎧'],
  [['smartwatch','watch','fitbit','garmin','apple watch'],  '⌚'],
  [['camera','dslr','mirrorless','gopro','lens'],  '📷'],
  [['gaming','game','console','playstation','xbox','nintendo'],  '🎮'],
  [['tv','television','monitor','display','projector'],  '🖥️'],
  [['keyboard','mechanical'],  '⌨️'],
  [['mouse','trackpad'],  '🖱️'],
  [['charger','cable','powerbank','battery','adapter'],  '🔋'],
  [['speaker','jbl','marshall','bose','soundbar'],  '🔊'],
  [['router','wifi','modem','hotspot'],  '📡'],
  [['tablet','ipad'],  '📟'],
  [['shirt','tshirt','polo','blouse','top','kurta'],  '👕'],
  [['dress','saree','lehenga','gown','skirt'],  '👗'],
  [['shoe','sneaker','sandal','boot','nike','adidas','footwear'],  '👟'],
  [['pant','jeans','trouser','shorts','chinos'],  '👖'],
  [['jacket','coat','hoodie','sweater','cardigan'],  '🧥'],
  [['bag','backpack','purse','handbag','rucksack','wildcraft'],  '🎒'],
  [['wallet','cardholder','purse'],  '👛'],
  [['sofa','couch','recliner'],  '🛋️'],
  [['chair','stool','ottoman'],  '🪑'],
  [['table','desk','dining'],  '🪞'],
  [['lamp','light','bulb','lantern'],  '💡'],
  [['bed','mattress','pillow','blanket','bedsheet'],  '🛏️'],
  [['bottle','thermos','flask'],  '🍶'],
  [['cup','mug','kettle'],  '☕'],
  [['kitchen','cooker','microwave','induction','instant pot'],  '🍳'],
  [['air purifier','purifier','hepa','vacuum'],  '💨'],
  [['cream','serum','lotion','moisturizer','sunscreen'],  '🧴'],
  [['lipstick','lipbalm','lip','mascara','foundation'],  '💄'],
  [['shampoo','conditioner','hair oil','hair'],  '🧖'],
  [['perfume','cologne','deodorant','body spray'],  '🌸'],
  [['soap','bodywash','cleanser','face wash'],  '🧼'],
  [['cricket','bat','stumps'],  '🏏'],
  [['football','soccer'],  '⚽'],
  [['gym','dumbbell','weight','barbell'],  '🏋️'],
  [['yoga','mat','pilates'],  '🧘'],
  [['cycle','bicycle','bike'],  '🚲'],
  [['badminton','shuttle','racket'],  '🏸'],
  [['book','novel','textbook','guide','atomic','rich dad','sapiens','habit'],  '📚'],
  [['magazine','comic','newspaper'],  '📰'],
];

function getEmoji(name = '') {
  const lower = (name || '').toLowerCase();
  for (const [keys, emoji] of EMOJI_RULES) {
    if (keys.some(k => lower.includes(k))) return emoji;
  }
  const fallbacks = ['🛍️','📦','⭐','🏷️','🎁','💎','🔑','✨'];
  return fallbacks[Math.abs(hashStr(name)) % fallbacks.length];
}

const CAT_RULES = [
  [['iphone', 'macbook', 'samsung galaxy', 'sony wh-', 'oneplus', 'airpods', 'logitech', 'jbl charge', 'realme buds', 'apple watch', 'headphone', 'laptop', 'smartphone', 'bluetooth speaker', 'earbuds', 'mouse', 'television', 'camera', 'tv', 'monitor', 'keyboard', 'charger'], 'Electronics'],
  [['nike air max', 'adidas ultraboost', 'levi', 'zara', 'wallet', 'jeans', 'dress', 'shirt', 'tshirt', 'jacket', 'handbag', 'sneakers', 'footwear', 'trousers', 'kurta', 'saree'], 'Fashion'],
  [['ikea', 'kallax', 'instant pot', 'air purifier', 'philips smart', 'cooker', 'bedsheet', 'pillow', 'sofa', 'shelf unit', 'vacuum', 'chair', 'table', 'lamp', 'furniture'], 'Home & Living'],
  [['niacinamide', 'lipstick', 'shampoo', 'serum', 'maybelline', 'loreal', "l'oreal", 'the ordinary', 'moisturizer', 'cream', 'face wash', 'perfume', 'makeup'], 'Beauty'],
  [['cricket', 'yoga mat', 'dumbbell', 'football', 'soccer', 'decathlon', 'badminton', 'racket', 'fitness', 'gym', 'cosco'], 'Sports'],
  [['atomic habits', 'rich dad', 'psychology of money', 'sapiens', 'james clear', 'robert kiyosaki', 'book', 'novel', 'textbook', 'paperback'], 'Books'],
];

function getCategoryLabel(text = '') {
  const lower = text.toLowerCase();
  for (const [keys, cat] of CAT_RULES) {
    if (keys.some(k => lower.includes(k))) return cat;
  }
  return 'General';
}

// Navbar shadow on scroll
window.addEventListener('scroll', () => {
  const nav = document.getElementById('navbar');
  if (nav) nav.style.boxShadow = window.scrollY > 10 ? '0 2px 20px rgba(0,0,0,.12)' : '';
}, { passive: true });
