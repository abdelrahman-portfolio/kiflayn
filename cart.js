(() => {
  const { products, shipping } = window.KiflaynCatalog;
  const storageKey = 'kiflayn-cart';
  const maxQuantity = 99;
  const numbers = new Intl.NumberFormat('ar-EG');
  const currency = new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

  function getStorage(type) {
    try {
      return window[type];
    } catch {
      return null;
    }
  }

  const local = getStorage('localStorage');
  const session = getStorage('sessionStorage');

  function read(storage) {
    try {
      return storage?.getItem(storageKey) ?? null;
    } catch {
      return null;
    }
  }

  function save(storage, value) {
    if (!storage) return false;
    try {
      storage.setItem(storageKey, value);
      return true;
    } catch {
      return false;
    }
  }

  function findProduct(id) {
    return Object.hasOwn(products, id) ? products[id] : undefined;
  }

  function normalizeQuantity(value) {
    if (typeof value === 'string' && value.trim()) value = Number(value);
    return Number.isFinite(value)
      ? Math.min(maxQuantity, Math.max(0, Math.trunc(value)))
      : null;
  }

  function readCart() {
    const quantities = Object.create(null);
    try {
      const saved = JSON.parse(read(session) ?? read(local) ?? '{}');
      const entries = saved?.items ?? saved;
      const pairs = Array.isArray(entries)
        ? entries.map((item) => [item?.id, item?.quantity ?? item?.qty])
        : Object.entries(entries ?? {});
      for (const [id, value] of pairs) {
        if (!findProduct(id)) continue;
        const quantity = normalizeQuantity(value?.quantity ?? value?.qty ?? value);
        if (quantity) quantities[id] = Math.min(maxQuantity, (quantities[id] || 0) + quantity);
      }
    } catch {
      // Treat data that cannot be parsed as an empty cart.
    }
    return quantities;
  }

  let quantities = readCart();
  let canPersist = true;

  function persistCart() {
    const value = JSON.stringify(quantities);
    if (save(local, value)) {
      try {
        session?.removeItem(storageKey);
      } catch {
        // Cart updates remain available when the fallback storage is blocked.
      }
      return true;
    }
    return save(session, value);
  }

  function getItems() {
    return Object.entries(quantities).map(([id, quantity]) => ({ id, ...products[id], quantity }));
  }

  function formatPrice(price) {
    return Number.isFinite(price) ? currency.format(price) : 'السعر يتأكد على واتساب';
  }

  function getTotal() {
    const items = getItems();
    if (items.some((item) => !Number.isFinite(item.price))) return null;
    return items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100;
  }

  function getTotals() {
    const subtotal = getTotal();
    const delivery = Object.keys(quantities).length ? shipping : 0;
    return { subtotal, shipping: delivery, total: subtotal === null ? null : subtotal + delivery };
  }

  function setQuantity(id, quantity) {
    if (!findProduct(id)) return 0;
    const previous = quantities[id] || 0;
    const next = normalizeQuantity(quantity);
    if (next === null || next === previous) return previous;
    if (next) quantities[id] = next;
    else delete quantities[id];
    canPersist = persistCart();
    updateCart();
    return next;
  }

  function add(id, quantity = 1) {
    return setQuantity(id, (quantities[id] || 0) + (normalizeQuantity(quantity) || 0));
  }

  window.KiflaynStore = Object.freeze({ getItems, formatPrice, getTotal, getTotals, setQuantity, add });

  function element(tag, className, value) {
    const result = document.createElement(tag);
    result.className = className;
    if (value !== undefined) result.textContent = value;
    return result;
  }

  const cartView = document.querySelector('[data-cart-view]');
  const itemList = cartView?.querySelector('[data-cart-items]');
  const cartEmpty = cartView?.querySelector('[data-cart-empty]');
  const cartContent = cartView?.querySelector('[data-cart-content]');
  const onCheckout = window.location.pathname.endsWith('/checkout.html');

  const cartBar = element('a', 'cart-bar');
  const barLabel = cartView ? 'كمّلي الطلب' : onCheckout ? 'عرض السلة' : 'افتحي السلة';
  const barCount = element('span', 'cart-bar-count');
  const barTotal = element('span', 'cart-bar-total');
  cartBar.href = cartView ? 'checkout.html' : 'cart.html';
  cartBar.hidden = true;
  cartBar.append(element('strong', 'cart-bar-label', barLabel), barCount, barTotal);

  const announcement = element('p', 'cart-announcement');
  announcement.setAttribute('role', 'status');
  document.body.append(announcement, cartBar);

  function announce(message, feedback = announcement) {
    feedback.textContent = message;
  }

  function createCartRow(item) {
    const row = element('li', 'cart-item');
    row.dataset.productId = item.id;
    const productLink = element('a', 'cart-item-name');
    productLink.href = item.url;
    if (item.image) {
      const image = element('img', 'cart-item-image');
      image.src = item.image;
      image.alt = '';
      image.width = 44;
      image.height = 52;
      productLink.append(image);
    }
    productLink.append(document.createTextNode(item.name));

    const quantity = element('label', 'cart-item-quantity', 'الكمية');
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = String(maxQuantity);
    input.step = '1';
    input.required = true;
    input.dataset.cartQuantity = item.id;
    input.setAttribute('aria-label', `كمية ${item.name}`);
    quantity.append(input);

    const remove = element('button', 'cart-item-remove', 'إزالة');
    remove.type = 'button';
    remove.dataset.removeProduct = item.id;
    remove.setAttribute('aria-label', `إزالة ${item.name} من السلة`);
    const price = formatPrice(item.price);
    const unitPrice = Number.isFinite(item.price) ? `${price} للقطعة` : price;
    row.append(productLink, element('p', 'cart-item-price', unitPrice), quantity, remove);
    return row;
  }

  function renderCartPage(items, totals) {
    if (!cartView) return;
    cartEmpty.hidden = items.length > 0;
    cartContent.hidden = items.length === 0;

    const rows = Array.from(itemList.children);
    if (rows.length !== items.length || rows.some((row, index) => row.dataset.productId !== items[index].id)) {
      itemList.replaceChildren(...items.map(createCartRow));
    }
    for (const input of itemList.querySelectorAll('[data-cart-quantity]')) {
      input.value = String(quantities[input.dataset.cartQuantity]);
    }

    cartView.querySelector('[data-cart-subtotal]').textContent = formatPrice(totals.subtotal);
    cartView.querySelector('[data-cart-shipping]').textContent = formatPrice(totals.shipping);
    cartView.querySelector('[data-cart-total]').textContent = formatPrice(totals.total);
  }

  function render() {
    const items = getItems();
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    const totals = getTotals();
    for (const badge of document.querySelectorAll('[data-cart-count]')) {
      badge.textContent = numbers.format(count);
    }
    barCount.textContent = `عدد القطع ${numbers.format(count)}`;
    barTotal.textContent = `الإجمالي ${formatPrice(totals.total)}`;
    cartBar.hidden = count === 0;
    renderCartPage(items, totals);
  }

  function updateCart() {
    render();
    document.dispatchEvent(new CustomEvent('kiflayn:cart-change'));
  }

  function addFromButton(button) {
    const id = button.dataset.addProduct;
    const quantityInput = button.form?.elements.namedItem('quantity');
    if (quantityInput && !quantityInput.reportValidity()) return;
    const previous = quantities[id] || 0;
    const quantity = add(id, quantityInput?.value ?? button.dataset.quantity ?? 1);
    const feedback = button.form?.querySelector('[data-cart-feedback]') ?? announcement;
    if (!canPersist) {
      announce('السلة اتحدّثت، لكن المتصفح لم يسمح بحفظها عند الانتقال لصفحة جديدة.', feedback);
    } else if (quantity > previous) {
      announce(`اتضاف ${products[id].name} للسلة. الكمية ${numbers.format(quantity)}.`, feedback);
    } else {
      announce(`الحد الأقصى ${numbers.format(maxQuantity)} قطعة لكل منتج.`, feedback);
    }
  }

  for (const field of document.querySelectorAll('[data-product-price]')) {
    const product = findProduct(field.dataset.productPrice);
    if (product) field.textContent = formatPrice(product.price);
  }

  for (const button of document.querySelectorAll('button[data-add-product]')) {
    if (!findProduct(button.dataset.addProduct)) continue;
    if (button.form && button.type === 'submit') {
      button.form.addEventListener('submit', (event) => {
        if (event.submitter && event.submitter !== button) return;
        event.preventDefault();
        addFromButton(button);
      });
    } else {
      button.addEventListener('click', () => addFromButton(button));
    }
    button.disabled = false;
  }

  cartView?.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('[data-cart-quantity]')) return;
    const id = input.dataset.cartQuantity;
    if (!input.checkValidity()) {
      input.value = String(quantities[id]);
      announce(`اختاري كمية من ١ إلى ${numbers.format(maxQuantity)}.`);
      return;
    }
    setQuantity(id, input.value);
  });

  cartView?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-product]');
    if (!button) return;
    const row = button.closest('.cart-item');
    const adjacent = row.nextElementSibling ?? row.previousElementSibling;
    const id = button.dataset.removeProduct;
    setQuantity(id, 0);
    announce(`اتشال ${products[id].name} من السلة.`);
    const next = adjacent
      ? itemList.querySelector(`[data-remove-product="${adjacent.dataset.productId}"]`)
      : cartEmpty.querySelector('a');
    next?.focus({ preventScroll: true });
  });

  window.addEventListener('storage', (event) => {
    if (event.storageArea !== local || (event.key !== storageKey && event.key !== null)) return;
    if (read(session) !== null) return;
    quantities = readCart();
    updateCart();
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || !canPersist) return;
    quantities = readCart();
    updateCart();
  });

  render();
})();
