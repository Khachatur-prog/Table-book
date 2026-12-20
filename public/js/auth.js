// Մուտքի և գրանցման ձևերը (ընդհանուր տրամաբանություն)։
// ?next=/ուղի՝ հաջող մուտքից հետո վերադառնում ենք այդ էջ (միայն նույն կայքի ներսում)

(function () {
  'use strict';

  const form = document.getElementById('auth-form');
  const kind = form.dataset.kind; // login կամ register
  const submitBtn = document.getElementById('submit-btn');
  const formError = document.getElementById('form-error');

  document.getElementById('theme-slot').appendChild(TB.themeButton());

  // Միայն նույն կայքի ներքին ուղի (/…), ոչ թե //այլ-կայք կամ http://…
  function nextUrl() {
    const next = new URLSearchParams(location.search).get('next') || '';
    return /^\/(?!\/)[^\s\\]*$/.test(next) ? next : '/';
  }

  // Մյուս ձևի հղումը պահում է next-ը
  const next = nextUrl();
  if (next !== '/') {
    const link = document.getElementById('switch-link');
    link.href = link.getAttribute('href') + '?next=' + encodeURIComponent(next);
  }

  const MESSAGES = {
    first_name: 'Գրեք ձեր անունը',
    last_name: 'Գրեք ձեր ազգանունը',
    email: 'Գրեք ճիշտ էլ. փոստ',
    telephone: 'Գրեք ճիշտ հեռախոսահամար',
    password: kind === 'register' ? 'Գաղտնաբառը պետք է ունենա առնվազն 8 նիշ' : 'Գրեք գաղտնաբառը'
  };

  const FIELDS = kind === 'register'
    ? ['first_name', 'last_name', 'email', 'telephone', 'password']
    : ['email', 'password'];

  // Ստուգում էջում (հարմարության համար)․ վերջնական ստուգումը կատարում է սերվերը
  function validate(data) {
    const errors = {};
    if (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = MESSAGES.email;
    if (kind === 'register') {
      if (!data.first_name) errors.first_name = MESSAGES.first_name;
      if (!data.last_name) errors.last_name = MESSAGES.last_name;
      const digits = data.telephone.replace(/\D/g, '').length;
      if (!/^[0-9+ -]+$/.test(data.telephone) || digits < 8 || digits > 15) errors.telephone = MESSAGES.telephone;
      if (data.password.length < 8) errors.password = MESSAGES.password;
    } else if (!data.password) {
      errors.password = MESSAGES.password;
    }
    return errors;
  }

  // Յուրաքանչյուր սխալը ցույց է տալիս իր դաշտի տակ և կուրսորը տանում առաջին սխալ դաշտին
  function showErrors(errors) {
    FIELDS.forEach(function (name) {
      const input = document.getElementById(name);
      const message = errors[name] || '';
      document.getElementById(name + '-error').textContent = message;
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    });
    formError.textContent = '';
    if (errors.form) {
      void formError.offsetWidth;
      formError.textContent = errors.form;
    }
    const firstInvalid = FIELDS.find(function (name) { return errors[name]; });
    if (firstInvalid) document.getElementById(firstInvalid).focus();
  }

  FIELDS.forEach(function (name) {
    document.getElementById(name).addEventListener('input', function () {
      this.removeAttribute('aria-invalid');
      document.getElementById(name + '-error').textContent = '';
    });
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const data = {};
    FIELDS.forEach(function (name) {
      const value = form.elements[name].value;
      data[name] = name === 'password' ? value : value.trim();
    });

    const errors = validate(data);
    if (Object.keys(errors).length > 0) {
      showErrors(errors);
      return;
    }
    showErrors({});

    const label = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.replaceChildren(TB.h('span', { class: 'spinner' }), label);
    try {
      await TB.api('POST', kind === 'register' ? '/api/register' : '/api/login', data);
      window.location.href = next;
      return;
    } catch (err) {
      showErrors(err.errors && Object.keys(err.errors).length ? err.errors : { form: err.message });
    }
    submitBtn.disabled = false;
    submitBtn.textContent = label;
  });

  // Եթե օգտատերն արդեն մուտք է գործել, տանում ենք գլխավոր էջ
  TB.loadUser().then(function (user) {
    if (user) window.location.replace(next);
  });
})();
