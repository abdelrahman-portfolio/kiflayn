(() => {
  const store = window.KiflaynStore;
  const addresses = window.KiflaynEgyptAddresses || {};
  const customValue = '__custom__';
  const form = document.querySelector('#checkout-form');
  const empty = document.querySelector('#checkout-empty');
  const intro = document.querySelector('#checkout-intro');
  const content = document.querySelector('#checkout-content');
  const itemsList = document.querySelector('#checkout-items');
  const subtotal = document.querySelector('#checkout-subtotal');
  const shipping = document.querySelector('#checkout-shipping');
  const total = document.querySelector('#checkout-total');
  const submit = document.querySelector('#checkout-submit');
  const name = document.querySelector('#customer-name');
  const phone = document.querySelector('#customer-phone');
  const governorate = document.querySelector('#governorate');
  const governorateCustom = document.querySelector('#governorate-custom');
  const city = document.querySelector('#city');
  const cityCustom = document.querySelector('#city-custom');
  const street = document.querySelector('#street');
  const building = document.querySelector('#building');
  const floor = document.querySelector('#floor');
  const apartment = document.querySelector('#apartment');
  const formatQuantity = new Intl.NumberFormat('ar-EG');
  const textFields = [
    [name, 'اكتبي اسمك بالكامل.'],
    [phone, 'اكتبي رقم موبايل مصري صحيح.'],
    [governorateCustom, 'اكتبي اسم المحافظة.'],
    [cityCustom, 'اكتبي اسم المدينة أو المنطقة.'],
    [street, 'اكتبي اسم الشارع.'],
    [building, 'اكتبي رقم أو اسم العمارة.'],
    [floor, 'اكتبي الدور.'],
    [apartment, 'اكتبي رقم أو وصف الشقة.'],
  ];

  function showManualField(field, visible) {
    field.parentElement.hidden = !visible;
    field.disabled = !visible;
    field.required = visible;
    field.setCustomValidity('');
    if (!visible) field.value = '';
  }

  function syncCityManualField() {
    showManualField(cityCustom, city.value === customValue);
  }

  function updateCities(previousCity = '', previousManualCity = '') {
    const governorateValue = governorate.value;
    const choices = addresses[governorateValue] || [];
    city.disabled = !governorateValue;
    city.replaceChildren(new Option(
      governorateValue ? 'اختاري المدينة أو المنطقة' : 'اختاري المحافظة الأول',
      '',
    ));
    if (governorateValue) {
      for (const cityLabel of choices) city.add(new Option(cityLabel, cityLabel));
      city.add(new Option('أخرى، اكتبي المدينة أو المنطقة', customValue));
      if (!choices.length) city.value = customValue;
      if (choices.includes(previousCity) || previousCity === customValue) city.value = previousCity;
    }
    cityCustom.value = previousManualCity;
    showManualField(governorateCustom, governorateValue === customValue);
    syncCityManualField();
  }

  function amountLabel(amount) {
    return Number.isFinite(amount) ? store.formatPrice(amount) : 'يتأكد على واتساب';
  }

  function renderSummary(items = store?.getItems() || []) {
    const hasItems = items.length > 0;
    empty.hidden = hasItems;
    intro.hidden = !hasItems;
    content.hidden = !hasItems;
    submit.disabled = !hasItems;

    const rows = items.map((item) => {
      const row = document.createElement('li');
      row.className = 'checkout-item';
      const product = document.createElement('span');
      product.className = 'checkout-item-name';
      product.textContent = `${item.name} × ${formatQuantity.format(item.quantity)}`;
      const itemMeta = document.createElement('span');
      itemMeta.className = 'checkout-item-meta';
      itemMeta.textContent = Number.isFinite(item.price)
        ? store.formatPrice(item.price * item.quantity)
        : 'السعر يتأكد';
      row.append(product, itemMeta);
      return row;
    });
    itemsList.replaceChildren(...rows);

    const totals = store?.getTotals() || {};
    subtotal.textContent = amountLabel(totals.subtotal);
    shipping.textContent = amountLabel(totals.shipping);
    total.textContent = amountLabel(totals.total);
  }

  function normalizeEgyptianMobile(value) {
    const digits = value
      .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
      .replace(/[\s()\-\u061c\u200e\u200f]/g, '');
    if (/^01[0125]\d{8}$/.test(digits)) return digits;
    const international = /^(?:\+20|0020|20)0?(1[0125]\d{8})$/.exec(digits);
    return international ? `0${international[1]}` : '';
  }

  const manualGovernorate = governorate.querySelector(`[value="${customValue}"]`);
  for (const governorateLabel of Object.keys(addresses)) {
    governorate.add(new Option(governorateLabel, governorateLabel), manualGovernorate);
  }
  updateCities();

  governorate.addEventListener('change', () => updateCities());
  city.addEventListener('change', syncCityManualField);
  for (const [field] of textFields) {
    field.addEventListener('input', () => field.setCustomValidity(''));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const items = store?.getItems() || [];
    if (!items.length) {
      renderSummary(items);
      return;
    }

    const normalizedPhone = normalizeEgyptianMobile(phone.value);
    for (const [field, error] of textFields) {
      const value = field === phone ? normalizedPhone : field.value.trim();
      field.setCustomValidity(field.disabled || value ? '' : error);
    }
    if (!form.reportValidity()) return;

    const destinationGovernorate = governorate.value === customValue ? governorateCustom.value.trim() : governorate.value;
    const destinationCity = city.value === customValue ? cityCustom.value.trim() : city.value;
    const totals = store.getTotals();
    const message = [
      'السلام عليكم، حابة أطلب من كفلين.',
      '',
      'محتويات السلة',
      ...items.map((item) => {
        const product = `- ${item.name} × ${formatQuantity.format(item.quantity)}`;
        return Number.isFinite(item.price)
          ? `${product} — ${store.formatPrice(item.price)} للقطعة، ${store.formatPrice(item.price * item.quantity)} الإجمالي`
          : `${product} — السعر يتأكد`;
      }),
      `إجمالي المنتجات: ${amountLabel(totals.subtotal)}`,
      `الشحن: ${amountLabel(totals.shipping)}`,
      `الإجمالي شامل الشحن: ${amountLabel(totals.total)}`,
      '',
      'بيانات التوصيل',
      `الاسم: ${name.value.trim()}`,
      `رقم الموبايل: ${normalizedPhone}`,
      `المحافظة: ${destinationGovernorate}`,
      `المدينة أو المنطقة: ${destinationCity}`,
      `الشارع: ${street.value.trim()}`,
      `العمارة: ${building.value.trim()}`,
      `الدور: ${floor.value.trim()}`,
      `الشقة: ${apartment.value.trim()}`,
      '',
      'من فضلكم أكدوا الطلب.',
    ].join('\n');

    window.location.assign(`https://wa.me/201110052544?text=${encodeURIComponent(message)}`);
  });

  document.addEventListener('kiflayn:cart-change', () => renderSummary());
  window.addEventListener('pageshow', () => {
    updateCities(city.value, cityCustom.value);
    renderSummary();
  });
  renderSummary();
})();
