// Kambou landing: FR (default, in the HTML) / EN toggle, mobile nav, small reveals.
(() => {
  const EN = {
    skip: 'Skip to content', menu: 'Menu',
    'nav.features': 'Features', 'nav.why': 'Why Kambou', 'nav.pricing': 'Pricing', 'nav.faq': 'FAQ', 'nav.login': 'Log in',
    'cta.signup': 'Sign up',
    'hero.eyebrow': 'Open-source cloud',
    'hero.title': 'Your files and photos,<br><em>everywhere you go.</em>',
    'hero.lead': 'Kambou is as easy as the big online storage services, but built on free and open-source software. Back up, sync and share without the hassle.',
    'hero.cta': 'Get started for free', 'hero.cta2': 'Learn more',
    'hero.p1': '100 GB free for the first year', 'hero.p2': 'Android, iPhone, desktop and web', 'hero.p3': 'Open source code',
    'mock.family': 'Family', 'mock.cv': 'Resume.docx', 'mock.upload': 'Auto backup… 12 photos',
    'features.kicker': 'Features', 'features.title': 'Everything you need, nothing complicated',
    'features.lead': 'The essentials of a modern cloud, designed for everyone.',
    'f1.t': 'Secure storage', 'f1.d': 'Your files are stored on secure servers, available remotely and protected if your devices are lost or stolen.',
    'f2.t': 'Easy sharing', 'f2.d': 'Share files and photos with anyone via a link, with an optional password or expiry date.',
    'f3.t': 'Instant sync', 'f3.d': 'Your files are automatically kept in sync between your phone, your computer and the web.',
    'f4.t': 'Automatic photo backup', 'f4.d': 'The mobile app uploads your new photos and videos to your Kambou as soon as you take them.',
    'f5.t': 'Version history', 'f5.d': 'Go back to an earlier version of a file, or restore something you deleted by mistake from the trash.',
    'f6.t': 'Open source', 'f6.d': 'Kambou runs on Nextcloud, free software reviewed by a large community. No black box.',
    'how.kicker': 'Simple as can be', 'how.title': 'Ready in 3 minutes',
    's1.t': 'Create your account', 's1.d': 'An email address and a password are all it takes. Your 100 GB are ready right away.',
    's2.t': 'Install the app', 's2.d': 'On Android, iPhone, Windows, macOS or Linux. Or simply use your browser.',
    's3.t': 'Your files follow you', 's3.d': 'Photos backed up, documents in sync, sharing in one click. That’s it.',
    'dl.get': 'Download for', 'dl.use': 'Use on the',
    'why.kicker': 'Why Kambou', 'why.title': 'The simplicity of a mainstream cloud, plus freedom',
    'why.lead': 'With proprietary services, your memories depend on code nobody can check. Kambou does the opposite: free software and open standards, so your data stays yours.',
    'why.c1': '<b>No lock-in:</b> export everything, any time, in standard formats.',
    'why.c2': '<b>Transparent:</b> the platform’s code is public and verifiable.',
    'why.c3': '<b>Compatible:</b> works with Nextcloud apps and the WebDAV, CalDAV and CardDAV standards.',
    'cmp.them': 'Proprietary cloud', 'cmp.r1': 'Sync, sharing, photo backup', 'cmp.r2': 'Mobile and desktop apps',
    'cmp.r3': 'Open source code', 'cmp.r4': 'Open standards (WebDAV…)', 'cmp.r5': 'Option to self-host',
    'pricing.kicker': 'Pricing', 'pricing.title': 'Start for free', 'pricing.lead': 'Yearly prices. Our other plans are coming very soon.',
    'plan.s100': '100 GB', 'plan.s200': '200 GB', 'plan.s500': '500 GB',
    'plan.badge': 'Launch offer', 'plan.free': '1 year free', 'plan.note': 'For our first 300 subscribers, then €14/year.',
    'plan.i1': 'All features', 'plan.i2': 'Mobile and desktop apps', 'plan.i3': 'Automatic photo backup', 'plan.cta': 'Get started',
    'plan.soon': 'Coming soon', 'plan.soonNote': 'For large photo libraries.', 'plan.familyNote': 'Ideal for the whole family.',
    'plan.payg': 'Pay as you go', 'plan.paygNote': 'Only pay for what you use.',
    'faq.title': 'Frequently asked questions',
    q1: 'What is Kambou?', a1: 'Kambou is an online storage service for your files and photos, like the mainstream services you already know, but built on Nextcloud, free and open-source software.',
    q2: 'What does “open source” mean for me?', a2: 'The software’s code is public: anyone can check how your data is handled. And because Kambou uses open standards, you can take your files and leave whenever you want.',
    q3: 'Can I use Kambou on several devices?', a3: 'Yes. Kambou works on Android, iPhone and iPad, Windows, macOS, Linux and in any browser. Your files are synced everywhere.',
    q4: 'What happens after the free year?', a4: 'The 100 GB plan becomes €14 per year. You will be notified before any billing and can export your data or delete your account at any time.',
    q5: 'How do I delete my account?', a5: 'Go to the <a href="https://kambou.com/deleteme">Account deletion</a> page. Remember to download your files first.',
    'final.title': 'Give your files a free cloud.',
    'footer.powered': 'Powered by <a href="https://nextcloud.com">Nextcloud</a>, free software.',
    'footer.privacy': 'Privacy policy', 'footer.terms': 'Terms of use', 'footer.delete': 'Account deletion', 'footer.help': 'Support',
  };
  const META = {
    fr: { title: document.title, desc: document.querySelector('meta[name=description]').content },
    en: { title: 'Kambou – Your open, simple and secure cloud', desc: 'Kambou: store, sync and share your files and photos. As simple as a mainstream cloud, but open source. 100 GB free for the first year.' },
  };

  // Snapshot the French text from the HTML so we can switch back.
  const FR = {};
  document.querySelectorAll('[data-i18n]').forEach((el) => { FR[el.dataset.i18n] = el.textContent; });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { FR[el.dataset.i18nHtml] = el.innerHTML; });

  const toggle = document.querySelector('[data-lang-toggle]');
  function setLang(lang) {
    const dict = lang === 'en' ? EN : FR;
    document.querySelectorAll('[data-i18n]').forEach((el) => { const v = dict[el.dataset.i18n]; if (v != null) el.textContent = v; });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => { const v = dict[el.dataset.i18nHtml]; if (v != null) el.innerHTML = v; });
    document.documentElement.lang = lang;
    document.title = META[lang].title;
    document.querySelector('meta[name=description]').content = META[lang].desc;
    toggle.textContent = lang === 'en' ? 'FR' : 'EN';
    toggle.setAttribute('aria-label', lang === 'en' ? 'Français' : 'English');
    try { localStorage.setItem('kambou-lang', lang); } catch (_) { /* storage unavailable */ }
  }
  let initial = '';
  try { initial = localStorage.getItem('kambou-lang') || ''; } catch (_) { initial = ''; }
  if (!initial) initial = (navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en';
  if (new URLSearchParams(location.search).get('lang') === 'en') initial = 'en';
  if (initial === 'en') setLang('en');
  toggle.addEventListener('click', () => setLang(document.documentElement.lang === 'en' ? 'fr' : 'en'));

  // Mobile nav
  const navBtn = document.querySelector('.nav-toggle');
  const links = document.getElementById('nav-links');
  navBtn.addEventListener('click', () => {
    const open = navBtn.getAttribute('aria-expanded') !== 'true';
    navBtn.setAttribute('aria-expanded', String(open));
    links.classList.toggle('open', open);
  });
  links.addEventListener('click', (e) => {
    if (e.target.closest('a')) { navBtn.setAttribute('aria-expanded', 'false'); links.classList.remove('open'); }
  });

  // Header border on scroll
  const header = document.querySelector('.site-header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Reveal on scroll
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.feature, .steps li, .plan, .compare, .platform').forEach((el) => { el.classList.add('reveal'); io.observe(el); });
  }

  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
})();
