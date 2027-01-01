(()=>{
window.KLBApp={modal,openChats,openWizard:()=>listingWizard(),openKeys:(i)=>keysModal(i),openProfile:(id)=>showPublicProfile(id),notify,getUser:()=>current,closeModal:()=>closeModal(),openLogin:()=>{try{$('#loginBtn').click()}catch(e){}},showDeals:()=>showDeals(),walletDialog:()=>walletDialog(),showProfile:()=>showProfile(),showFavorites:()=>showFavorites(),openChat:(id)=>openChat(id),depositDialog:()=>depositDialog(),withdrawDialog:()=>withdrawDialog(),walletHistory:()=>SB?sbHistory():walletHistoryDialog(),walletInfo:()=>({main:wallet(current.id),bonus:walletBonusBal,reserved:walletReserved,escrow:walletEscrow})};
const SB=window.KLBBackend&&window.KLBBackend.configured?window.KLBBackend:null;let walletBal=0,walletBonusBal=0,walletReserved=0,walletEscrow=0;
const STORE='klb_users',SESSION='klb_current_user',SELLERS='klb_sellers',ORDERS='klb_orders',LISTINGS='klb_listings',FAV='klb_favorites',PENDING_CHAT='klb_pending_chat';
let remoteFavoriteIds = new Set();
const requestedChat=new URLSearchParams(location.search).get('chat');
if(requestedChat&&/^[0-9a-f-]{20,}$/i.test(requestedChat)){sessionStorage.setItem(PENDING_CHAT,requestedChat);const cleanUrl=location.pathname+location.hash;history.replaceState({},'',cleanUrl);}
function openPendingChatIfReady(){const chatId=sessionStorage.getItem(PENDING_CHAT);if(!chatId)return;if(!current){authDialog('login');notify('Войди в аккаунт продавца или покупателя — затем откроется нужный чат.');return;}sessionStorage.removeItem(PENDING_CHAT);openChats(chatId);}
const read=(k,d=[])=>{try{return JSON.parse(localStorage.getItem(k)??JSON.stringify(d))}catch{return d}},write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
let users=read(STORE,[]);
let current=SB?null:read(SESSION,null);if(current&&!users.some(u=>u.id===current.id&&u.status!=='Заблокирован')){current=null;localStorage.removeItem(SESSION)}
const $=s=>document.querySelector(s),toast=$('#toast');let toastTimer,chatRefreshTimer=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KLB_CATALOG_CATEGORIES = [
  {slug:'fortnite',name:'Fortnite',mark:'F',description:'Аккаунты, подарки, наборы, предметы и услуги Fortnite',subs:[['accounts','Аккаунты'],['gifts','Подарки'],['bundles','Наборы'],['battle-pass','Боевой пропуск'],['subscriptions','Подписки'],['boost','Буст'],['services','Услуги'],['items','Предметы'],['twitch-drops','Twitch Drops'],['design','Дизайн'],['other','Другое']]},
  {slug:'steam',name:'Steam',mark:'S',description:'Игры, аккаунты, пополнение и цифровые услуги Steam',subs:[['games','Игры'],['accounts','Аккаунты'],['top-up','Пополнение баланса'],['region-change','Смена региона'],['rewards','Награды Steam'],['items','Предметы'],['services','Услуги'],['other','Другое']]},
  {slug:'roblox',name:'Roblox',mark:'R',description:'Robux, аккаунты, предметы и услуги Roblox',subs:[['robux','Robux'],['accounts','Аккаунты'],['subscriptions','Подписки'],['items','Предметы'],['boost','Буст'],['services','Услуги'],['other','Другое']]},
  {slug:'claude',name:'Claude',mark:'✳',description:'Подписки, аккаунты и услуги Claude',subs:[['services','Услуги'],['accounts','Аккаунты'],['subscriptions','Подписки'],['clean-accounts','Чистые аккаунты'],['other','Другое']]},
  {slug:'gta6',name:'GTA VI',mark:'VI',description:'Цифровые товары, ключи и услуги GTA',subs:[['games','Игры'],['accounts','Аккаунты'],['keys','Ключи'],['currency','Валюта и предметы'],['services','Услуги'],['other','Другое']]},
  {slug:'playstation',name:'PlayStation',mark:'P',description:'Игры, аккаунты, пополнение и подписки PlayStation',subs:[['games','Игры'],['accounts','Аккаунты'],['top-up','Пополнение кошелька'],['subscriptions','Подписки'],['region-change','Смена региона'],['services','Услуги'],['other','Другое']]},
  {slug:'chatgpt',name:'ChatGPT',mark:'◎',description:'Подписки, аккаунты и цифровые услуги ChatGPT',subs:[['subscriptions','Подписки'],['accounts','Аккаунты'],['services','Услуги'],['other','Другое']]},
  {slug:'telegram',name:'Telegram',mark:'➤',description:'Telegram Premium, подарки и цифровые услуги',subs:[['subscriptions','Premium'],['gifts','Подарки'],['accounts','Аккаунты'],['services','Услуги'],['other','Другое']]},
  {slug:'brawl-stars',name:'Brawl Stars',mark:'★',description:'Аккаунты, предметы и услуги Brawl Stars',subs:[['accounts','Аккаунты'],['items','Предметы'],['boost','Буст'],['services','Услуги'],['other','Другое']]},
  {slug:'tiktok',name:'TikTok',mark:'♪',description:'Аккаунты и услуги продвижения TikTok',subs:[['accounts','Аккаунты'],['services','Услуги'],['other','Другое']]},
  {slug:'other',name:'Другое',mark:'＋',description:'Другие цифровые товары и услуги',subs:[['keys','Ключи и коды'],['accounts','Аккаунты'],['subscriptions','Подписки'],['services','Услуги'],['digital-goods','Цифровые товары'],['other','Другое']]}
];
const catIconHtml=c=>c.image?`<img src="${esc(c.image)}" alt="" loading="lazy">`:esc(c.mark||String(c.name||'?')[0]);
function renderRootCategories(){
  const host=document.getElementById('rootCategoryList');if(!host)return;
  const act=activeRootCategory||'all';
  host.innerHTML=`<button class="category${act==='all'?' active':''}" data-root-category="all"><span class="cat-icon">✦</span><span class="category-copy"><b>Все товары</b><small>Вся витрина KLB</small></span></button>`+KLB_CATALOG_CATEGORIES.map(c=>`<button class="category${act===c.slug?' active':''}" data-root-category="${esc(c.slug)}"><span class="cat-icon${c.image?' has-img':''}">${catIconHtml(c)}</span><span class="category-copy"><b>${esc(c.name)}</b><small>${esc(c.description||'')}</small></span></button>`).join('');
}
async function loadCategories(){
  try{
    if(!SB||!SB.categories)return;
    const list=await SB.categories();
    if(!Array.isArray(list)||!list.length)return;
    KLB_CATALOG_CATEGORIES.splice(0,KLB_CATALOG_CATEGORIES.length,...list.map(c=>({slug:c.slug,name:c.name,mark:c.mark||'',image:c.image_url||'',description:c.description||'',subs:(Array.isArray(c.subs)&&c.subs.length?c.subs:[['other','Другое']])})));
    if(activeRootCategory&&!KLB_CATALOG_CATEGORIES.some(c=>c.slug===activeRootCategory)){activeRootCategory=null;activeSubcategory='all'}
    renderRootCategories();setCatalogContext();
  }catch(e){console.warn('Categories:',e)}
}
let activeRootCategory=null, activeSubcategory='all';
const categoryForSlug=slug=>KLB_CATALOG_CATEGORIES.find(c=>c.slug===slug)||KLB_CATALOG_CATEGORIES.find(c=>c.slug==='other');
const catalogSubcategoryName=(root,slug)=>categoryForSlug(root)?.subs.find(s=>s[0]===slug)?.[1]||'Другое';
const legacyListingKind=sub=>({accounts:'accounts',keys:'keys',subscriptions:'subscriptions',services:'services',games:'games',items:'games',gifts:'games',bundles:'games','battle-pass':'games',boost:'services','twitch-drops':'games',design:'services','top-up':'services','region-change':'services',rewards:'games',robux:'games',currency:'games','clean-accounts':'accounts',rent:'services','digital-goods':'other'}[sub]||'other');
function organicListingCompare(a,b){const ar=Number(a.seller_rating||0),br=Number(b.seller_rating||0);if(br!==ar)return br-ar;const ac=Number(a.seller_review_count||0),bc=Number(b.seller_review_count||0);if(bc!==ac)return bc-ac;const ap=Number(a.price||0),bp=Number(b.price||0);if(ap!==bp)return ap-bp;return String(b.created_at||'').localeCompare(String(a.created_at||''));}
function arrangeCategoryListings(items){
  const promoted=items.filter(x=>Number(x.promotion_rank)>0).sort((a,b)=>Number(a.promotion_rank)-Number(b.promotion_rank)||String(b.promoted_at||'').localeCompare(String(a.promoted_at||'')));
  const organic=items.filter(x=>!(Number(x.promotion_rank)>0)).sort(organicListingCompare);
  const slots=new Map();
  promoted.forEach(item=>{let position=Math.max(1,Number(item.promotion_rank)||1);while(slots.has(position))position++;slots.set(position,item)});
  const out=[];let freeIndex=0;
  for(let position=1;out.length<items.length;position++){if(slots.has(position))out.push(slots.get(position));else if(freeIndex<organic.length)out.push(organic[freeIndex++]);else{const next=promoted.find(item=>!out.includes(item));if(next)out.push(next);else break}}
  return out;
}

function notify(m){toast.textContent=m;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3000)}
function syncModalViewport(){const vv=window.visualViewport;const h=vv&&vv.height?vv.height:window.innerHeight;const top=vv&&Number.isFinite(vv.offsetTop)?vv.offsetTop:0;document.documentElement.style.setProperty('--klb-vh',`${Math.round(h)}px`);document.documentElement.style.setProperty('--klb-vv-top',`${Math.round(top)}px`)}
if(window.visualViewport){window.visualViewport.addEventListener('resize',syncModalViewport);window.visualViewport.addEventListener('scroll',syncModalViewport)}window.addEventListener('resize',syncModalViewport);window.addEventListener('orientationchange',()=>setTimeout(syncModalViewport,120));
const pkHue=t=>{let h=0;for(const ch of String(t||''))h=(h*31+ch.charCodeAt(0))%360;return h};
const pkShort=d=>{if(!d)return'';const x=new Date(d);return isNaN(x)?'':x.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
const pkLong=d=>{const x=new Date(d);if(isNaN(x))return'';const y=x.getFullYear()!==new Date().getFullYear();return x.toLocaleDateString('ru-RU',y?{day:'numeric',month:'long',year:'numeric'}:{day:'numeric',month:'long'})+' в '+x.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})};
const pkSince=d=>{const x=new Date(d);return isNaN(x)?'':x.toLocaleDateString('ru-RU',{day:'numeric',month:'long'}).replace(/^\d+\s/,'')+' '+x.getFullYear()};
const pkSeen=d=>{const x=new Date(d);if(!d||isNaN(x))return 'давно';const mins=Math.floor((Date.now()-x)/60000);if(mins<1)return 'только что';if(mins<60)return mins+' мин. назад';const hm=x.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),day=a=>new Date(a.getFullYear(),a.getMonth(),a.getDate()),diff=Math.round((day(new Date())-day(x))/86400000);if(diff<=0)return 'сегодня в '+hm;if(diff===1)return 'вчера в '+hm;return x.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})+' в '+hm};
const pkPresence=(pr,cls='')=>{if(!pr)return '';return pr.online?`<span class="pk-presence on ${cls}">🟢 В сети</span>`:`<span class="pk-presence off ${cls}">🔴 Не в сети${pr.last_seen_at?` (был(а) последний раз ${esc(pkSeen(pr.last_seen_at))})`:''}</span>`};
const pkPlural=(n,f)=>{n=Math.abs(n)%100;const k=n%10;return n>10&&n<20?f[2]:k>1&&k<5?f[1]:k===1?f[0]:f[2]};
const pkStars=r=>{const n=Math.max(0,Math.min(5,Math.round(Number(r)||0)));return'<span class="pk-stars" aria-label="Рейтинг '+n+' из 5">'+'<i class="on">★</i>'.repeat(n)+'<i>★</i>'.repeat(5-n)+'</span>'};
const pkAva=(name,cls='')=>`<span class="pk-ava ${cls}" style="--h:${pkHue(name)}">${esc((name||'?')[0].toUpperCase())}</span>`;
const pkVerified='<svg class="pk-ver" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.4 1.9 3-.2 1 2.9 2.5 1.7-.9 2.9.9 2.9-2.5 1.7-1 2.9-3-.2L12 22l-2.4-1.9-3 .2-1-2.9-2.5-1.7.9-2.9-.9-2.9 2.5-1.7 1-2.9 3 .2z" fill="#3d63ff"/><path d="M8 12.2l2.7 2.7L16.2 9.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function modal(title,body,actions=''){clearInterval(chatRefreshTimer);chatRefreshTimer=null;if(window.KLBPages&&window.KLBPages.take&&window.KLBPages.take(title,body,actions))return;syncModalViewport();const m=$('#appModal');document.documentElement.classList.add('klb-modal-open');document.body.classList.add('klb-modal-open');m.innerHTML=`<div class="modal-backdrop" data-close></div><section class="app-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="modal-x" type="button" data-close aria-label="Закрыть окно">×</button><h2>${title}</h2>${body}${actions}</section>`;m.classList.add('open');m.querySelectorAll('[data-close]').forEach(el=>el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();closeModal()}));const panel=m.querySelector('.app-modal');panel.addEventListener('click',e=>e.stopPropagation());panel.addEventListener('focusin',e=>{if(e.target.matches('input,textarea,select'))setTimeout(()=>{try{e.target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})}catch{}},180)});}
function closeModal(){clearInterval(chatRefreshTimer);chatRefreshTimer=null;const m=$('#appModal');m.classList.remove('open');m.innerHTML='';document.documentElement.classList.remove('klb-modal-open');document.body.classList.remove('klb-modal-open')}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#appModal').classList.contains('open'))closeModal()});
function refreshHeader(){
  const btn=$('#loginBtn'),balanceBtn=$('#balanceBtn'),balanceText=$('#headerBalance'),chatsBtn=$('#chatsBtn'),footerAdmin=$('#footerAdminLink');
  const staff=!!current&&(current.role==='admin'||Number(current.moderator_level||0)>0);
  if(footerAdmin)footerAdmin.hidden=!staff;
  if(chatsBtn){chatsBtn.hidden=!current;chatsBtn.onclick=()=>openChats()}
  if(!current){btn.innerHTML='Войти <span>↗</span>';btn.onclick=()=>authDialog('login');balanceBtn.hidden=true;return}
  btn.innerHTML=`<span class="user-pill"><span class="user-avatar">${esc(current.username[0].toUpperCase())}</span>${esc(current.username)} <span>⌄</span></span>`;
  btn.onclick=profileMenu;balanceBtn.hidden=false;balanceText.textContent=(wallet(current.id)+walletBonusBal).toLocaleString('ru-RU')+' ₽';balanceBtn.onclick=walletDialog;
}
function profileMenu(){if(SB){refreshProfile().then(()=>{if(current)profileMenuView()});return}profileMenuView()}
function profileMenuView(){modal(`Привет, ${esc(current.username)}!`, `<div class="profile-menu"><button data-profile="profile">👤 Мой профиль</button><button data-profile="deals">⇄ Мои сделки</button><button data-profile="favorites">♡ Избранное</button><button data-profile="chats">✉ Чаты и сделки</button><button data-profile="wallet">◈ Кошелёк · ${(wallet(current.id)+walletBonusBal).toLocaleString('ru-RU')} ₽</button>${current.role==='seller'?'<button data-profile="seller">♙ Панель продавца</button>':''}${current.role==='admin'?'<button data-profile="store">🏪 Объявления KLB STORE</button>':''}${(current.role==='admin'||Number(current.moderator_level||0)>0)?'<button class="admin-shortcut" data-profile="admin">🛡 Войти в админ-панель</button>':''}<button class="logout-action" data-profile="logout">↪ Выйти</button></div>`);document.querySelectorAll('#appModal [data-profile]').forEach(b=>b.addEventListener('click',()=>{const action=b.dataset.profile;closeModal();switch(action){case'profile':showProfile();break;case'deals':showDeals();break;case'favorites':showFavorites();break;case'chats':openChats();break;case'wallet':walletDialog();break;case'seller':case'store':sellerDashboard();break;case'admin':location.href='admin-login.html';break;case'logout':if(SB)SB.logout().catch(()=>{});walletBal=0;walletBonusBal=0;walletReserved=0;walletEscrow=0;current=null;remoteFavoriteIds=new Set();localStorage.removeItem(SESSION);refreshHeader();render();notify('Вы вышли из аккаунта')}}))}
function authDialog(mode='login'){
  const signup=mode==='signup';
  const telegramClientId=String(window.KLB_SUPABASE_CONFIG?.telegramClientId||'').trim();
  const telegramRedirectUri=String(window.KLB_SUPABASE_CONFIG?.telegramRedirectUri||'').trim();
  const telegramEnabled=/^\d+$/.test(telegramClientId)&&/^https:\/\//i.test(telegramRedirectUri);
  const inTelegramMiniApp=!!(window.Telegram?.WebApp?.initData);
  const telegramBlock=telegramEnabled?'<div class="telegram-login-divider">или</div><div id="telegramLoginMount" class="telegram-login-mount"><button type="button" class="tg-auth-button">'+(inTelegramMiniApp?'Продолжить с Telegram':'Войти через Telegram')+'</button></div>':'';
  modal(signup?'Создать аккаунт':'Вход в KLB STORE',`<form id="authForm" class="modal-form">${signup?'<label>Никнейм / логин<input name="username" minlength="3" maxlength="24" required autocomplete="username" placeholder="Твой ник"></label>':'<label>Логин<input name="username" required autocomplete="username" placeholder="Логин"></label>'}<label>Пароль<input name="password" type="password" minlength="4" required autocomplete="current-password" placeholder="Пароль"></label>${signup?'<label>Повтор пароля<input name="confirm" type="password" minlength="4" required placeholder="Повтори пароль"></label>':''}<p class="form-error" id="authError"></p><button class="primary-action" type="submit">${signup?'Зарегистрироваться':'Войти'}</button><button class="link-action" type="button" id="switchAuth">${signup?'Уже есть аккаунт? Войти':'Нет аккаунта? Зарегистрироваться'}</button>${telegramBlock}</form>`);
  $('#authForm').addEventListener('submit',e=>{
    e.preventDefault();
    const fd=new FormData(e.target),username=(fd.get('username')||'').trim(),password=fd.get('password'),err=$('#authError');
    if(SB){sbAuth(signup,username,password,fd.get('confirm'),err);return}
    if(signup){
      if(username.length<3){err.textContent='Никнейм должен быть не короче 3 символов';return}
      if(password!==fd.get('confirm')){err.textContent='Пароли не совпадают';return}
      if(users.some(u=>u.username.toLowerCase()===username.toLowerCase())){err.textContent='Этот логин уже занят';return}
      const user={id:'u'+Date.now(),username,password,role:'user',joined:new Date().toISOString(),status:'Активен',sellerStatus:'Нет'};
      users.push(user);write(STORE,users);setCurrent(user);closeModal();notify('Аккаунт создан. Добро пожаловать!');
    }else{
      const user=users.find(u=>u.username.toLowerCase()===username.toLowerCase()&&u.password===password);
      if(!user){err.textContent='Неверный логин или пароль';return}
      if(user.status==='Заблокирован'){err.textContent='Аккаунт заблокирован администратором';return}
      setCurrent(user);closeModal();notify('Вход выполнен');
    }
  });
  $('#switchAuth').onclick=()=>authDialog(signup?'login':'signup');
  if(telegramEnabled&&$('#telegramLoginMount')){
    const button=$('#telegramLoginMount .tg-auth-button');
    button.onclick=async()=>{
      button.disabled=true;button.textContent='Переход в Telegram…';
      try{
        if(window.Telegram?.WebApp?.initData) await handleTelegramMiniAppStartup(true);
        else await beginTelegramOidcLogin(telegramClientId,telegramRedirectUri);
      }catch(error){button.disabled=false;button.textContent=window.Telegram?.WebApp?.initData?'Продолжить с Telegram':'Войти через Telegram';const mount=$('#telegramLoginMount');mount.insertAdjacentHTML('beforeend',`<small class=\"telegram-login-error\">${esc(error?.message||'Не удалось начать вход через Telegram.')}</small>`);}
    };
  }

}

function base64Url(bytes){
  let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function randomUrlSafe(length=32){const bytes=new Uint8Array(length);crypto.getRandomValues(bytes);return base64Url(bytes);}
async function beginTelegramOidcLogin(clientId,redirectUri){
  if(!window.isSecureContext||!crypto?.subtle)throw new Error('Для входа через Telegram нужен HTTPS.');
  if(!SB)throw new Error('Сначала подключи Supabase.');
  const state=randomUrlSafe(32);
  const verifier=randomUrlSafe(48);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  const challenge=base64Url(new Uint8Array(digest));
  sessionStorage.setItem('klb_telegram_oidc_pending',JSON.stringify({state,verifier,redirectUri,createdAt:Date.now()}));
  const params=new URLSearchParams({
    client_id:clientId,
    redirect_uri:redirectUri,
    response_type:'code',
    scope:'openid profile telegram:bot_access',
    state,
    code_challenge:challenge,
    code_challenge_method:'S256'
  });
  // Use Telegram's documented OIDC Authorization Code + PKCE flow.
  location.assign(`https://oauth.telegram.org/auth?${params.toString()}`);
}
async function handleTelegramOidcCallback(){
  const params=new URLSearchParams(location.search);
  const code=params.get('code');
  const oauthError=params.get('error');
  if(!code&&!oauthError)return false;
  const state=params.get('state');
  const savedRaw=sessionStorage.getItem('klb_telegram_oidc_pending');
  sessionStorage.removeItem('klb_telegram_oidc_pending');
  // Remove one-time authorization code from the address bar immediately.
  history.replaceState({},document.title,location.pathname+location.hash);
  if(oauthError)throw new Error(params.get('error_description')||oauthError);
  if(!savedRaw)throw new Error('Сессия входа Telegram не найдена. Начни вход заново.');
  let saved;try{saved=JSON.parse(savedRaw)}catch{throw new Error('Не удалось прочитать данные входа Telegram.');}
  if(!state||state!==saved.state)throw new Error('Проверка state не прошла. Начни вход через Telegram заново.');
  if(Date.now()-Number(saved.createdAt||0)>10*60*1000)throw new Error('Время входа Telegram истекло. Попробуй ещё раз.');
  if(!SB)throw new Error('Supabase не подключён.');
  const result=await SB.telegramLoginCode(code,saved.verifier,saved.redirectUri);
  await refreshProfile();
  if(!current)throw new Error('Telegram подтвердил вход, но профиль KLB STORE не загрузился.');
  notify(result.is_new?'Аккаунт через Telegram создан!':'Вход через Telegram выполнен');
  if(sessionStorage.getItem(PENDING_CHAT))openPendingChatIfReady();
  if(result.is_new)promptTelegramPasswordSetup();
  return true;
}

function setupTelegramMiniAppUi(){
  const tg=window.Telegram?.WebApp;
  if(!tg)return;
  try{
    tg.ready();
    tg.expand();
    if(typeof tg.setHeaderColor==='function')tg.setHeaderColor('#080b12');
    if(typeof tg.setBackgroundColor==='function')tg.setBackgroundColor('#080b12');
    document.documentElement.classList.add('klb-telegram-miniapp');
    const applyViewport=()=>{
      const h=Number(tg.viewportStableHeight||tg.viewportHeight||0);
      if(h>0)document.documentElement.style.setProperty('--tg-viewport-stable-height',`${Math.round(h)}px`);
    };
    applyViewport();
    tg.onEvent?.('viewportChanged',applyViewport);
  }catch(e){console.warn('KLB Telegram WebApp UI setup:',e)}
}

function promptTelegramPasswordSetup(){
  modal('Задай пароль',`<p class="modal-lead">Аккаунт создан через Telegram. Придумай пароль, чтобы при желании входить на KLB STORE также по логину и паролю.</p><form id="telegramPasswordForm" class="modal-form"><label>Новый пароль<input name="password" type="password" minlength="6" required autocomplete="new-password"></label><label>Повтори пароль<input name="confirm" type="password" minlength="6" required autocomplete="new-password"></label><p class="form-error" id="telegramPasswordError"></p><button class="primary-action">Сохранить пароль</button><button type="button" class="link-action" id="skipTelegramPassword">Позже</button></form>`);
  $('#skipTelegramPassword').onclick=closeModal;
  $('#telegramPasswordForm').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget;
    if(f.elements.password.value!==f.elements.confirm.value){$('#telegramPasswordError').textContent='Пароли не совпадают.';return;}
    const b=f.querySelector('button.primary-action');b.disabled=true;
    try{const {error}=await SB.client.auth.updateUser({password:f.elements.password.value});if(error)throw error;modal('Готово','<p class="modal-lead">Пароль сохранён. Теперь можно входить через Telegram или по логину и паролю.</p>');}
    catch(err){$('#telegramPasswordError').textContent=SB.ruError(err);b.disabled=false;}
  };
}

async function handleTelegramMiniAppStartup(force=false){
  const tg=window.Telegram?.WebApp;
  const initData=typeof tg?.initData==='string'?tg.initData:'';
  if(!tg||!initData)return false;
  setupTelegramMiniAppUi();
  if(!SB)throw new Error('KLB STORE не подключён к Supabase.');
  const session=await SB.session();
  if(session?.user){
    const linked=await SB.linkTelegramMiniApp(initData);
    window.KLB_TELEGRAM_LINKED_IN_MINIAPP=true;
    await refreshProfile();
    if(!current)throw new Error('Telegram привязан, но профиль KLB STORE не загрузился.');
    notify(linked?.already_linked?'Telegram уже привязан к этому аккаунту.':'Telegram привязан к текущему аккаунту KLB STORE.');
  }else{
    const result=await SB.telegramMiniAppLogin(initData);
    await refreshProfile();
    if(!current)throw new Error('Telegram подтвердил пользователя, но профиль KLB STORE не загрузился.');
    window.KLB_TELEGRAM_LINKED_IN_MINIAPP=true;
    notify(result.is_new?'Аккаунт KLB STORE создан через Telegram!':'Вход в KLB STORE через Telegram выполнен.');
    if(result.is_new)promptTelegramPasswordSetup();
  }
  await loadCatalog();
  if(sessionStorage.getItem(PENDING_CHAT))openPendingChatIfReady();
  return true;
}

async function refreshProfile(){
  if(!SB)return;
  try{
    const p=await SB.profile();
    if(!p||p.status==='blocked'){
      if(p)await SB.logout();
      current=null;remoteFavoriteIds=new Set();walletBal=0;walletBonusBal=0;walletReserved=0;walletEscrow=0;refreshHeader();return;
    }
    current={id:p.id,username:p.username,role:p.role,moderator_level:Number(p.moderator_level||0)};
    try{
      const legacyIds=read(FAV,{})[current.id]||[];
      remoteFavoriteIds=new Set(await SB.migrateLegacyFavoriteListingIds(legacyIds));
    }catch(favError){remoteFavoriteIds=new Set();console.warn('KLB favorites load failed:',favError)}
    await refreshWallet();
    render();
  }catch(e){console.error(e)}
}
async function refreshWallet(){if(!SB||!current)return;try{const w=await SB.wallet();walletBal=w.available;walletBonusBal=w.bonus_available||0;walletReserved=w.reserved;walletEscrow=w.escrow||0}catch(e){console.error(e)}refreshHeader()}
async function sbAuth(signup,username,password,confirm,err){err.textContent='';const btn=document.querySelector('#authForm button[type=submit]');btn.disabled=true;try{if(signup){if(!/^[a-zA-Z0-9_]{3,24}$/.test(username))throw new Error('Логин: 3–24 символа, латиница, цифры и _');if(password.length<6)throw new Error('Пароль должен быть не короче 6 символов.');if(password!==confirm)throw new Error('Пароли не совпадают');await SB.register(username,password)}await SB.login(username,password);await refreshProfile();if(!current)throw new Error('Не удалось войти. Если аккаунт только что создан, отключи подтверждение email в настройках Supabase Auth.');closeModal();notify(signup?'Аккаунт создан. Добро пожаловать!':'Вход выполнен');if(sessionStorage.getItem(PENDING_CHAT))openPendingChatIfReady()}catch(e){err.textContent=SB.ruError(e);btn.disabled=false}}

function setCurrent(user){current={id:user.id,username:user.username,role:user.role};write(SESSION,current);refreshHeader()}
const BANKS=['Сбербанк','Т-Банк','ВТБ','Альфа-Банк','Газпромбанк','ПСБ','Совкомбанк','Россельхозбанк','Московский кредитный банк','Банк Санкт-Петербург','ОТП Банк','МТС Банк','Уралсиб','Почта Банк','Яндекс Банк','Банк ДОМ.РФ','Райффайзенбанк','ЮниКредит Банк','АК БАРС','Русский Стандарт','Озон Банк','Другой банк'];
const BANK_BRANDS={
  'Сбербанк':{mark:'S',tone:'sber'},'Т-Банк':{mark:'Т',tone:'tbank'},'ВТБ':{mark:'ВТБ',tone:'vtb'},'Альфа-Банк':{mark:'A',tone:'alfa'},'Газпромбанк':{mark:'Г',tone:'gaz'},'ПСБ':{mark:'ПСБ',tone:'psb'},'Совкомбанк':{mark:'С',tone:'sovkom'},'Россельхозбанк':{mark:'РСХБ',tone:'rshb'},'Московский кредитный банк':{mark:'МКБ',tone:'mkb'},'Банк Санкт-Петербург':{mark:'БСПБ',tone:'bspb'},'ОТП Банк':{mark:'OTP',tone:'otp'},'МТС Банк':{mark:'МТС',tone:'mts'},'Уралсиб':{mark:'U',tone:'uralsib'},'Почта Банк':{mark:'ПБ',tone:'pochta'},'Яндекс Банк':{mark:'Я',tone:'yandex'},'Банк ДОМ.РФ':{mark:'ДОМ',tone:'dom'},'Райффайзенбанк':{mark:'R',tone:'raiff'},'ЮниКредит Банк':{mark:'U',tone:'unicredit'},'АК БАРС':{mark:'АК',tone:'akbars'},'Русский Стандарт':{mark:'РС',tone:'rsb'},'Озон Банк':{mark:'O',tone:'ozon'},'Другой банк':{mark:'+',tone:'neutral'}
};
const walletKey='klb_wallets',depositKey='klb_deposits',withdrawKey='klb_withdrawals',walletSettingsKey='klb_wallet_settings';
function wallet(userId){if(SB)return walletBal;const w=read(walletKey,{});return Number(w[userId]||0)}
function setWallet(userId,value){const w=read(walletKey,{});w[userId]=Math.max(0,Number(value)||0);write(walletKey,w);if(current&&current.id===userId)refreshHeader()}
function walletHistory(userId){return read('klb_wallet_history',[]).filter(x=>x.userId===userId)}
function addLedger(userId,kind,amount,ref,note){const h=read('klb_wallet_history',[]);h.push({id:'W'+Date.now()+Math.random().toString(36).slice(2,6),userId,kind,amount:Number(amount),ref,note,date:new Date().toISOString()});write('klb_wallet_history',h)}
function walletDialog(){if(!current){authDialog('login');return}if(window.KLBPages&&window.KLBPages.enter)window.KLBPages.enter('wallet');if(SB){refreshWallet().then(walletDialogView);return}walletDialogView()}
function walletDialogView(){modal('Кошелёк',`<div class="wallet-balance"><span>Обычный баланс · можно вывести</span><b>${wallet(current.id).toLocaleString('ru-RU')} ₽</b>${SB&&walletBonusBal>0?`<div class="wallet-bonus-balance"><span>Бонусный баланс · только на покупки</span><b>${walletBonusBal.toLocaleString('ru-RU')} ₽</b><small>Бонусы нельзя вывести или обменять на обычный баланс. При покупке они используются в первую очередь.</small></div>`:''}<span style="margin-top:10px">Всего доступно для покупок: <b>${(wallet(current.id)+walletBonusBal).toLocaleString('ru-RU')} ₽</b></span>${SB&&walletReserved>0?`<span style="margin-top:8px">В обработке (вывод): ${walletReserved.toLocaleString('ru-RU')} ₽</span>`:''}${SB&&walletEscrow>0?`<span style="margin-top:8px">Оплаченные заказы до подтверждения: ${walletEscrow.toLocaleString('ru-RU')} ₽</span>`:''}</div><div class="profile-menu"><button data-wallet="deposit">＋ Пополнить баланс</button><button data-wallet="withdraw">↗ Вывести средства</button><button data-wallet="history">◷ История операций</button><button data-wallet="chats">✉ Чаты и сделки</button></div>`);document.querySelectorAll('#appModal [data-wallet],#pageView [data-wallet]').forEach(b=>b.addEventListener('click',()=>{const a=b.dataset.wallet;if(a==='deposit')depositDialog();if(a==='withdraw')withdrawDialog();if(a==='history')walletHistoryDialog();if(a==='chats')openChats()}))}
async function sbDepositDialog(){modal('Пополнение баланса','<div class="empty-modal">Загрузка…</div>');let ins;try{ins=await SB.depositInstructions()}catch(e){modal('Пополнение баланса',`<p class="form-error">${esc(SB.ruError(e))}</p>`);return}if(!ins.bank||!ins.details){modal('Пополнение баланса','<div class="empty-modal">Реквизиты для пополнения ещё не настроены администратором. Попробуй позже.</div>');return}modal('Пополнение баланса',`<form class="modal-form" id="depositForm"><label>Сумма, ₽<input name="amount" type="number" min="100" max="1000000" step="1" required placeholder="Например, 1000"></label><p class="modal-lead">После создания заявки переведи деньги на указанные реквизиты и обязательно укажи код в комментарии к переводу.</p><p><b>Банк:</b> ${esc(ins.bank)}<br><b>Реквизиты:</b> ${esc(ins.details)}</p><p class="form-error" id="depositError"></p><button class="primary-action">Создать заявку</button></form>`);$('#depositForm').onsubmit=async e=>{e.preventDefault();const amount=Number(new FormData(e.target).get('amount')),btn=e.target.querySelector('button');if(!(amount>=100&&amount<=1000000)){$('#depositError').textContent='Минимум 100 ₽, максимум 1 000 000 ₽';return}btn.disabled=true;try{const r=await SB.createDeposit(amount);modal('Заявка создана',`<div class="order-success"><span>✓</span><h3>Переведи ${amount.toLocaleString('ru-RU')} ₽</h3><p><b>${esc(ins.bank)}</b><br>${esc(ins.details)}</p><div class="wallet-code">${esc(r.comment_code)}</div><p class="modal-lead">Укажи этот код в комментарии к переводу. Начисление произойдёт после проверки администратором.</p><button class="primary-action" id="depositPaid">Я оплатил(а)</button><button class="secondary-action" id="depositDone">Закрыть</button></div>`);$('#depositDone').onclick=closeModal;$('#depositPaid').onclick=async()=>{try{await SB.markDepositChecking(r.id);closeModal();notify('Заявка передана на проверку')}catch(er){notify(SB.ruError(er))}}}catch(er){$('#depositError').textContent=SB.ruError(er);btn.disabled=false}}}
async function sbWithdraw(v){const btn=document.querySelector('#withdrawForm button[type=submit]');btn.disabled=true;try{await SB.createWithdrawal(v);await refreshWallet();closeModal();notify('Заявка на вывод отправлена')}catch(e){$('#withdrawError').textContent=SB.ruError(e);btn.disabled=false}}
async function sbHistory(){modal('История кошелька','<div class="empty-modal">Загрузка…</div>');try{const [led,deps,wds]=await Promise.all([SB.ledger(),SB.myDeposits(),SB.myWithdrawals()]);const L={deposit:'Пополнение',withdrawal_reserve:'Вывод: резерв',withdrawal_refund:'Вывод: возврат',withdrawal_paid:'Вывод: выплачено',purchase:'Покупка',purchase_escrow:'Обычные средства · оплата заказа',bonus_grant:'Бонус начислен администрацией',bonus_purchase:'Бонусные средства использованы на покупку',bonus_refund:'Возврат бонусных средств',sale:'Продажа до комиссии',commission:'Комиссия KLB STORE · 5%',adjustment:'Корректировка'};const reqs=[...deps.map(d=>({t:d.created_at,title:'Заявка на пополнение · код '+d.comment_code,st:SB.labels.DEP[d.status]||d.status,amt:Number(d.amount)})),...wds.map(d=>({t:d.created_at,title:'Заявка на вывод',st:SB.labels.WDR[d.status]||d.status,amt:-Number(d.amount)}))].sort((a,b)=>b.t.localeCompare(a.t));const row=(title,sub,amt)=>`<article class="deal-row"><div><b>${esc(title)}</b><small>${esc(sub)}</small></div><div class="deal-price">${amt>0?'+':''}${amt.toLocaleString('ru-RU')} ₽</div></article>`;modal('История кошелька',(reqs.length?`<h3>Заявки</h3><div class="deal-list">${reqs.map(r=>row(r.title,new Date(r.t).toLocaleString('ru-RU')+' · '+r.st,r.amt)).join('')}</div>`:'')+(led.length?`<h3>Операции по балансу</h3><div class="deal-list">${led.map(x=>row(L[x.operation]||x.operation,new Date(x.created_at).toLocaleString('ru-RU'),Number(x.amount))).join('')}</div>`:'')||'<div class="empty-modal">Операций пока нет.</div>')}catch(e){modal('История кошелька',`<p class="form-error">${esc(SB.ruError(e))}</p>`)}}
function depositDialog(){if(SB){sbDepositDialog();return}const settings=read(walletSettingsKey,{}),bank=settings.depositBank||'Банк не настроен',card=settings.depositCard||'Реквизиты пока не указаны';modal('Пополнение баланса',`<form class="modal-form" id="depositForm"><label>Сумма, ₽<input name="amount" type="number" min="100" max="1000000" step="1" required placeholder="Например, 1000"></label><p class="modal-lead">После создания заявки переведи деньги на указанные реквизиты и обязательно укажи код в комментарии к переводу.</p><p><b>Банк:</b> ${esc(bank)}<br><b>Реквизиты:</b> ${esc(card)}</p><p class="form-error" id="depositError"></p><button class="primary-action">Создать заявку</button></form>`);$('#depositForm').onsubmit=e=>{e.preventDefault();const amount=Number(new FormData(e.target).get('amount'));if(amount<100||amount>1000000){$('#depositError').textContent='Минимум 100 ₽, максимум 1 000 000 ₽';return}let code;const all=read(depositKey,[]);do{code=String(Math.floor(10000+Math.random()*90000))}while(all.some(x=>x.code===code&&['Ожидает оплаты','Проверка'].includes(x.status)));const req={id:'D'+Date.now(),userId:current.id,username:current.username,amount,code,bank,card,status:'Ожидает оплаты',created:new Date().toISOString()};all.push(req);write(depositKey,all);modal('Заявка создана',`<div class="order-success"><span>✓</span><h3>Переведи ${amount.toLocaleString('ru-RU')} ₽</h3><p><b>${esc(bank)}</b><br>${esc(card)}</p><div class="wallet-code">${code}</div><p class="modal-lead">Укажи этот код в комментарии к переводу. Код уникален для заявки. Начисление произойдёт после проверки администратором.</p><button class="primary-action" id="depositDone">Понятно</button></div>`);$('#depositDone').onclick=closeModal}}
function withdrawDialog(){
  const bankBrand = (bank) => {
    const brand = BANK_BRANDS[bank] || { mark: 'Б', tone: 'neutral' };
    return `<span class="pay-brand pay-brand-${brand.tone}" aria-hidden="true">${esc(brand.mark)}</span>`;
  };
  const bankOptions = BANKS.map(bank => `<button type="button" class="bank-option${bank==='Сбербанк'?' is-selected':''}" role="option" aria-selected="${bank==='Сбербанк'?'true':'false'}" data-bank-option="${esc(bank)}">${bankBrand(bank)}<span class="bank-option-name">${esc(bank)}</span><span class="bank-option-check" aria-hidden="true">✓</span></button>`).join('');
  modal('Вывод средств', `
    <form class="modal-form withdraw-form" id="withdrawForm">
      <div class="withdraw-section-label">Способ вывода</div>
      <div class="withdraw-method-grid" role="radiogroup" aria-label="Способ вывода">
        <button type="button" class="withdraw-method-card is-active" data-method-option="bank" role="radio" aria-checked="true">
          <span class="withdraw-method-icon method-card-icon" aria-hidden="true"><svg viewBox="0 0 32 32"><rect x="4" y="7" width="24" height="18" rx="4"/><path d="M4 13h24M9 20h6"/></svg></span>
          <span class="withdraw-method-copy"><b>На карту банка</b><small>Перевод по номеру телефона</small></span>
          <span class="withdraw-method-check" aria-hidden="true">✓</span>
        </button>
        <button type="button" class="withdraw-method-card" data-method-option="sbp" role="radio" aria-checked="false">
          <span class="withdraw-method-icon method-sbp-icon" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M7 11h16l-4-4M25 21H9l4 4M23 11l3 3-3 3M9 21l-3-3 3-3"/></svg></span>
          <span class="withdraw-method-copy"><b>Перевод по СБП</b><small>Моментальный перевод по телефону</small></span>
          <span class="withdraw-method-check" aria-hidden="true">✓</span>
        </button>
        <button type="button" class="withdraw-method-card" data-method-option="usdt" role="radio" aria-checked="false">
          <span class="withdraw-method-icon method-usdt-icon" aria-hidden="true">₮</span>
          <span class="withdraw-method-copy"><b>USDT TRC20</b><small>Криптовалютный перевод в сети TRON</small></span>
          <span class="withdraw-method-check" aria-hidden="true">✓</span>
        </button>
      </div>
      <input type="hidden" name="method" value="bank">

      <div class="withdraw-bank-fields" id="withdrawFields">
        <label><span id="bankFieldLabel">Банк получателя</span>
          <div class="bank-picker" id="withdrawBankPicker">
            <button type="button" class="bank-picker-trigger" id="bankPickerTrigger" aria-expanded="false" aria-controls="bankPickerMenu">
              ${bankBrand('Сбербанк')}
              <span class="bank-picker-selected"><b id="selectedBankName">Сбербанк</b><small>Выбери банк для получения средств</small></span>
              <svg class="bank-picker-chevron" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7 5 5 5-5"/></svg>
            </button>
            <div class="bank-picker-menu" id="bankPickerMenu" hidden>
              <div class="bank-picker-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/></svg><input type="search" id="bankSearch" placeholder="Найти банк…" autocomplete="off" aria-label="Найти банк"></div>
              <div class="bank-picker-options" role="listbox" aria-label="Список банков">${bankOptions}</div>
            </div>
            <input type="hidden" name="bank" value="Сбербанк">
          </div>
        </label>
        <label><span id="phoneFieldLabel">Номер телефона получателя</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 900 000-00-00"></label>
      </div>
      <label id="cryptoField" class="withdraw-crypto-field" hidden>Адрес USDT TRC20<input name="address" placeholder="T..." autocomplete="off" spellcheck="false"></label>
      <label>Сумма в рублях<input name="amount" type="number" min="500" step="1" required inputmode="numeric" placeholder="Минимум 500"></label>
      <div class="withdraw-balance-note"><span class="withdraw-note-icon" aria-hidden="true">i</span><span>Доступно для вывода (обычный баланс): <b>${wallet(current.id).toLocaleString('ru-RU')} ₽</b>. Бонусные средства не входят в эту сумму и не выводятся. Минимальная сумма вывода — 500 ₽. Заявка будет проверена администратором. Для USDT сумма указывается в рублёвом эквиваленте; выплата производится вручную в сети TRC20.</span></div>
      <p class="form-error" id="withdrawError"></p>
      <button type="submit" class="primary-action withdraw-submit">Отправить заявку</button>
    </form>`);

  const f = $('#withdrawForm');
  const methodInput = f.elements.method;
  const bankFields = $('#withdrawFields');
  const cryptoField = $('#cryptoField');
  const phoneInput = f.elements.phone;
  const addressInput = f.elements.address;
  const bankPicker = $('#withdrawBankPicker');
  const bankTrigger = $('#bankPickerTrigger');
  const bankMenu = $('#bankPickerMenu');
  const bankSearch = $('#bankSearch');
  const bankHidden = f.elements.bank;

  const setMethod = (value) => {
    methodInput.value = value;
    f.querySelectorAll('[data-method-option]').forEach(button => {
      const active = button.dataset.methodOption === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    const isCrypto = value === 'usdt';
    bankFields.hidden = isCrypto;
    cryptoField.hidden = !isCrypto;
    phoneInput.required = !isCrypto;
    addressInput.required = isCrypto;
    $('#phoneFieldLabel').textContent = value === 'sbp' ? 'Номер телефона для СБП' : 'Номер телефона получателя';
  };
  f.querySelectorAll('[data-method-option]').forEach(button => button.addEventListener('click', () => setMethod(button.dataset.methodOption)));

  const openBankMenu = () => {
    bankMenu.hidden = false;
    bankTrigger.setAttribute('aria-expanded', 'true');
    bankSearch.value = '';
    bankMenu.querySelectorAll('[data-bank-option]').forEach(option => option.hidden = false);
    setTimeout(() => bankSearch.focus({ preventScroll: true }), 30);
  };
  const closeBankMenu = () => {
    bankMenu.hidden = true;
    bankTrigger.setAttribute('aria-expanded', 'false');
  };
  bankTrigger.addEventListener('click', () => bankMenu.hidden ? openBankMenu() : closeBankMenu());
  bankSearch.addEventListener('input', () => {
    const query = bankSearch.value.trim().toLocaleLowerCase('ru-RU');
    bankMenu.querySelectorAll('[data-bank-option]').forEach(option => {
      option.hidden = !option.dataset.bankOption.toLocaleLowerCase('ru-RU').includes(query);
    });
  });
  bankMenu.querySelectorAll('[data-bank-option]').forEach(option => option.addEventListener('click', () => {
    const bank = option.dataset.bankOption;
    bankHidden.value = bank;
    $('#selectedBankName').textContent = bank;
    const logo = bankPicker.querySelector('.bank-picker-trigger .pay-brand');
    logo.outerHTML = bankBrand(bank);
    bankMenu.querySelectorAll('[data-bank-option]').forEach(item => {
      const selected = item === option;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    closeBankMenu();
  }));
  f.addEventListener('click', event => {
    if (!bankPicker.contains(event.target) && !bankMenu.hidden) closeBankMenu();
  });
  f.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !bankMenu.hidden) {
      event.preventDefault();
      closeBankMenu();
      bankTrigger.focus();
    }
  });

  setMethod('bank');
  f.onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(f);
    const method = String(fd.get('method'));
    const amount = Number(fd.get('amount'));
    const balance = wallet(current.id);
    const bank = String(fd.get('bank') || '');
    const phone = String(fd.get('phone') || '').trim();
    const address = String(fd.get('address') || '').trim();
    const error = $('#withdrawError');
    error.textContent = '';

    if (!Number.isFinite(amount) || amount < 500) { error.textContent = 'Минимальная сумма вывода 500 ₽'; return; }
    if (amount > balance) { error.textContent = 'Недостаточно средств'; return; }
    if (method !== 'usdt' && (!bank || !/^\+?[0-9 ()-]{10,18}$/.test(phone))) { error.textContent = 'Укажи банк и корректный номер телефона'; return; }
    if (method === 'usdt' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) { error.textContent = 'Проверь адрес TRC20'; return; }

    const payload = { method, amount, bank, phone, address };
    if (SB) { sbWithdraw(payload); return; }
    setWallet(current.id, balance - amount);
    addLedger(current.id, 'withdrawal_reserve', -amount, 'pending', 'Средства зарезервированы для вывода');
    const req = { id: 'R' + Date.now(), userId: current.id, username: current.username, method, bank, phone, address, amount, status: 'Ожидает выплаты', created: new Date().toISOString() };
    const requests = read(withdrawKey, []);
    requests.push(req);
    write(withdrawKey, requests);
    closeModal();
    notify('Заявка на вывод отправлена');
  };
}
function walletHistoryDialog(){if(SB){sbHistory();return}const h=walletHistory(current.id).slice().reverse();modal('История кошелька',h.length?`<div class="deal-list">${h.map(x=>`<article class="deal-row"><div><b>${esc(x.note||x.kind)}</b><small>${new Date(x.date).toLocaleString('ru-RU')} · ${esc(x.ref||'')}</small></div><div class="deal-price">${x.amount>0?'+':''}${Number(x.amount).toLocaleString('ru-RU')} ₽</div></article>`).join('')}</div>`:'<div class="empty-modal">Операций пока нет.</div>')}
const sbListing=r=>({id:r.id,title:r.title,description:r.description,category:r.category,catalog_category:r.catalog_category||'other',catalog_subcategory:r.catalog_subcategory||'other',price:Number(r.price),stock:r.stock,image:r.image_url||'',status:SB.labels.LST[r.status]||r.status,note:r.moderation_note});
function sellerDashboard(){if(SB){SB.myListings().then(rows=>sellerDashboardView(rows.map(sbListing))).catch(e=>notify(SB.ruError(e)));return}sellerDashboardView(read(LISTINGS,[]).filter(p=>p.userId===current.id))}
async function keysModal(item){
  let info;try{info=await SB.listingKeysGet(item.id)}catch(e){notify(SB.ruError(e));return}
  let on=!!info.auto_delivery;
  modal('Автовыдача: '+item.title,`<div class="klb-keys"><div class="klb-auto"><button type="button" class="klb-sw${on?' on':''}" id="kkSw" aria-pressed="${on}"><i></i></button><div><b>⚡ Автовыдача</b><small>Ключи выдаются покупателю сами сразу после оплаты</small></div></div><div id="kkBody"></div><p class="form-error" id="kkErr" role="alert"></p><button class="primary-action" id="kkSave">Сохранить</button></div>`);
  const body=()=>{$('#kkBody').innerHTML=on?`<textarea class="wz-input" id="kkKeys" rows="9" placeholder="Ключ 1&#10;Ключ 2&#10;Ключ 3" spellcheck="false">${esc((info.keys||[]).join('\n'))}</textarea><p class="wz-hint">По одному ключу в строке, максимум 30. Порядок важен: следующая покупка получает следующий ключ. Свободных: <b id="kkCnt">${(info.keys||[]).length}</b> · уже выдано: ${Number(info.sold||0)}. Выданные ключи не повторяются.</p>`:'<p class="wz-hint">Автовыдача выключена: товар выдаётся вручную в чате сделки.</p>';const k=$('#kkKeys');if(k)k.addEventListener('input',()=>{$('#kkCnt').textContent=klbKeyList(k.value).length})};
  body();
  $('#kkSw').onclick=()=>{const k=$('#kkKeys');if(k)info.keys=klbKeyList(k.value);on=!on;$('#kkSw').classList.toggle('on',on);$('#kkSw').setAttribute('aria-pressed',on);body()};
  $('#kkSave').onclick=async()=>{const btn=$('#kkSave');btn.disabled=true;$('#kkErr').textContent='';try{const k=$('#kkKeys');const r=await SB.saveListingKeys(item.id,on&&k?klbKeyList(k.value).join('\n'):'',on);closeModal();notify(on?`Автовыдача включена. Ключей в наличии: ${r.free}`+(r.duplicates_skipped?` (повторы пропущены: ${r.duplicates_skipped})`:''):'Автовыдача выключена');sellerDashboard()}catch(e){$('#kkErr').textContent=SB.ruError(e);btn.disabled=false}};
}
function sellerDashboardView(items){
  const storeAdmin=current?.role==='admin';
  modal(storeAdmin?'Объявления KLB STORE':'Панель продавца',`<div class="wallet-balance"><span>${storeAdmin?'Объявления магазина':'Мои объявления'}</span><b>${items.length}</b></div><p class="modal-lead">${storeAdmin?'Новые объявления будут размещены от имени KLB STORE и отправлены на модерацию.':'Управляй своими товарами. Одобренное объявление можно продвинуть в топ выбранной категории за 49 ₽.'}</p><button class="primary-action" id="createListing">＋ ${storeAdmin?'Создать объявление от имени KLB STORE':'Создать объявление'}</button>${items.length?`<div class="deal-list">${items.map(p=>`<article class="deal-row seller-listing-row"><div><b>${esc(p.title)}</b><small>${esc(p.status)} · ${Number(p.price).toLocaleString('ru-RU')} ₽ · ${esc(categoryForSlug(p.catalog_category).name)} / ${esc(catalogSubcategoryName(p.catalog_category,p.catalog_subcategory))}${p.note?' · '+esc(p.note):''}</small></div><div class="seller-listing-actions"><button class="text-btn" data-seller-edit="${p.id}">Редактировать</button>${SB?`<button class="text-btn" data-seller-keys="${p.id}">⚡ Автовыдача${p.auto_delivery?' ✓':''}</button>`:''}${SB&&p.status==='Активно'&&!storeAdmin?`<button class="promote-listing-btn" data-seller-promote="${p.id}">Продвинуть за 49 ₽</button>`:''}${SB&&p.status==='Активно'?`<button class="text-btn" data-seller-pause="${p.id}">Снять с продажи</button>`:''}${SB&&p.status==='Приостановлено'?`<button class="text-btn" data-seller-resume="${p.id}">Вернуть на проверку</button>`:''}</div></article>`).join('')}</div>`:'<div class="empty-modal">Объявлений пока нет.</div>'}`);
  $('#createListing').onclick=()=>listingForm();
  document.querySelectorAll('#appModal [data-seller-keys]').forEach(b=>b.addEventListener('click',()=>{const item=items.find(p=>String(p.id)===b.dataset.sellerKeys);if(item)keysModal(item)}));
  document.querySelectorAll('#appModal [data-seller-edit]').forEach(b=>b.addEventListener('click',()=>{const item=items.find(p=>String(p.id)===b.dataset.sellerEdit);if(item)listingForm(item)}));
  document.querySelectorAll('#appModal [data-seller-promote]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{const result=await SB.promoteListing(b.dataset.sellerPromote);await refreshWallet();notify(`Объявление продвинуто! Списано ${Number(result.amount||49).toLocaleString('ru-RU')} ₽.`);await sellerDashboard()}catch(e){notify(SB.ruError(e));b.disabled=false}}));
  document.querySelectorAll('#appModal [data-seller-pause],#appModal [data-seller-resume]').forEach(b=>b.addEventListener('click',async()=>{try{await SB.updateListing(b.dataset.sellerPause||b.dataset.sellerResume,{status:b.dataset.sellerPause?'paused':'pending'});notify(b.dataset.sellerPause?'Объявление снято с продажи':'Объявление отправлено на проверку');sellerDashboard()}catch(e){notify(SB.ruError(e))}}));
}
async function sbSaveListing(edit,item,v,file){const form=document.querySelector('#listingForm'),btn=form?.querySelector('button[type=submit],button:not([type])'),errorBox=form?.querySelector('#listingSubmitError');if(btn)btn.disabled=true;if(errorBox)errorBox.textContent='';try{if(file){if(file.size>1500000)throw new Error('Изображение слишком большое. Максимум 1,5 МБ');v.image_url=await SB.uploadImage(file)}const saved=edit?await SB.updateListing(item.id,v):await SB.createListing(v);if(!saved?.id)throw new Error('Сервер не подтвердил сохранение объявления.');if(saved.status&&saved.status!=='pending')throw new Error('Объявление сохранено, но сервер присвоил неожиданный статус: '+saved.status);closeModal();notify(current?.role==='admin'?'Объявление KLB STORE отправлено на модерацию':'Объявление отправлено на модерацию')}catch(e){const message=SB.ruError(e);if(errorBox)errorBox.textContent='Не удалось отправить объявление: '+message;else notify('Не удалось отправить объявление: '+message);if(btn)btn.disabled=false}}
function listingForm(item=null){
  if(!item&&SB&&typeof listingWizard==="function"){listingWizard();return}
  const edit=!!item,storeAdmin=current?.role==='admin';
  const rootSlug=item?.catalog_category||'other';
  const subSlug=item?.catalog_subcategory||'other';
  const rootOptions=KLB_CATALOG_CATEGORIES.map(c=>`<option value="${c.slug}" ${rootSlug===c.slug?'selected':''}>${esc(c.name)}</option>`).join('');
  const subOptions=categoryForSlug(rootSlug).subs.map(([slug,label])=>`<option value="${slug}" ${subSlug===slug?'selected':''}>${esc(label)}</option>`).join('');
  modal(edit?'Редактирование объявления':(storeAdmin?'Новое объявление KLB STORE':'Новое объявление'),`${storeAdmin?'<p class="modal-lead">Публикация от имени магазина KLB STORE.</p>':''}<form id="listingForm" class="modal-form"><label>Название<input name="title" maxlength="100" required value="${esc(item?.title||'')}"></label><label>Изображение карточки<input name="image" type="file" accept="image/*"></label><label>Описание<textarea name="description" rows="5" maxlength="3000" required>${esc(item?.description||'')}</textarea></label><label>Категория / игра<select name="catalog_category" id="listingRootCategory" required>${rootOptions}</select></label><label>Подкатегория<select name="catalog_subcategory" id="listingSubcategory" required>${subOptions}</select></label><label>Цена, ₽<input name="price" type="number" min="1" step="1" required value="${esc(item?.price||'')}"></label><label>Количество<input name="stock" type="number" min="1" max="30" step="1" required value="${esc(item?.stock||1)}"></label><p class="modal-lead">Объявление попадёт в выбранную категорию и подкатегорию после одобрения администрацией. ${storeAdmin?'В каталоге продавцом будет указано KLB STORE.':'После одобрения можно продвинуть объявление в топ категории за 49 ₽.'}</p><p class="form-error" id="listingSubmitError" role="alert" aria-live="polite"></p><button class="primary-action" type="submit">${edit?'Сохранить и отправить на проверку':'Отправить на модерацию'}</button></form>`);
  const rootSelect=$('#listingRootCategory'),subSelect=$('#listingSubcategory');
  rootSelect.addEventListener('change',()=>{const cat=categoryForSlug(rootSelect.value);subSelect.innerHTML=cat.subs.map(([slug,label])=>`<option value="${slug}">${esc(label)}</option>`).join('')});
  $('#listingForm').onsubmit=e=>{e.preventDefault();const f=e.target,fd=new FormData(f),price=Number(fd.get('price')),stock=Number(fd.get('stock')),root=String(fd.get('catalog_category')),sub=String(fd.get('catalog_subcategory'));if(price<=0)return;if(!Number.isInteger(stock)||stock<1||stock>30){notify('Количество должно быть от 1 до 30.');return}const category=legacyListingKind(sub);const finish=image=>{const arr=read(LISTINGS,[]);if(edit){const ix=arr.findIndex(p=>String(p.id)===String(item.id));if(ix>=0)arr[ix]={...arr[ix],title:fd.get('title').trim(),description:fd.get('description').trim(),category,catalog_category:root,catalog_subcategory:sub,price,stock,image,status:'На проверке'}}else arr.push({id:'P'+Date.now(),userId:current.id,seller:current.username,title:fd.get('title').trim(),description:fd.get('description').trim(),category,catalog_category:root,catalog_subcategory:sub,price,stock,image,status:'На проверке',created:new Date().toISOString()});write(LISTINGS,arr);closeModal();notify('Объявление отправлено на модерацию')};const file=f.elements.image.files[0];if(SB){sbSaveListing(edit,item,{title:fd.get('title').trim(),description:fd.get('description').trim(),category,catalog_category:root,catalog_subcategory:sub,price,stock:Number(fd.get('stock'))},file);return}if(file){if(file.size>1500000){notify('Изображение слишком большое. Максимум 1,5 МБ');return}const r=new FileReader();r.onload=()=>finish(r.result);r.readAsDataURL(file)}else finish(item?.image||'')};
}
/* ---------- Мастер создания объявления (пошагово) ---------- */
const WZ_STEPS=['start','root','sub','method','chars','photo','about','price','data'];
const WZ_FEE=0.05;
const WZ_METHODS=[['Внутриигровой магазин','Донат со входом в аккаунт'],['Промокод / ключ','Активация кода без входа в аккаунт'],['Передача аккаунта','Логин и пароль после оплаты'],['Услуга','Выполняется по договорённости в чате']];
const WZ_PLATFORMS=['ПК','PlayStation','Xbox','Mobile','Другое'];
const WZ_REGIONS=['Любой','Россия','Турция','Франция','США','Другое'];
const WZ_NEEDS=['Почта','Пароль','Логин','Ник в игре','Другое'];
const WZ_GAME_ROOTS=['fortnite','steam','roblox','gta6','playstation','brawl-stars'];
const WZ_TITLES={root:'Выберите раздел товаров',sub:'Выберите категорию',method:'Способ передачи',chars:'Характеристики',photo:'Фото',about:'О товаре',price:'Цена',data:'Данные товара'};
let wz=null;
const wzRound=n=>Math.round(n*100)/100;
const wzFmt=n=>Number(n||0).toLocaleString('ru-RU',{maximumFractionDigits:2});
const klbKeyList=t=>{const seen=new Set(),out=[];String(t||'').split(/\r?\n/).forEach(x=>{x=x.trim();if(x&&!seen.has(x)){seen.add(x);out.push(x)}});return out};
function wzOk(){const s=wz;switch(WZ_STEPS[s.i]){case'sub':return!!s.sub;case'method':return!!s.method;case'about':{const kn=klbKeyList(s.keys).length;return s.title.trim().length>=3&&s.desc.trim().length>=10&&(!s.auto||(kn>=1&&kn<=30))}case'price':{const p=Number(s.price),k=s.auto?klbKeyList(s.keys).length:Number(s.stock);return Number.isInteger(p)&&p>=1&&Number.isInteger(k)&&k>=1&&k<=30}default:return true}}
function wzCompress(file){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{try{const W=1200,H=900,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');const r=Math.max(W/img.width,H/img.height),w=img.width*r,h=img.height*r;g.fillStyle='#10121c';g.fillRect(0,0,W,H);g.drawImage(img,(W-w)/2,(H-h)/2,w,h);c.toBlob(b=>{URL.revokeObjectURL(url);b?resolve(new File([b],'listing.jpg',{type:'image/jpeg'})):reject(new Error('Не удалось обработать изображение'))},'image/jpeg',.86)}catch(e){reject(e)}};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Не удалось прочитать изображение'))};img.src=url})}
function wzRender(){
  const s=wz,host=$('#wz');if(!host)return;const step=WZ_STEPS[s.i],root=s.root?categoryForSlug(s.root):null,last=s.i===WZ_STEPS.length-1;
  const panel=document.querySelector('#appModal .app-modal');if(panel)panel.classList.toggle('wz-splash',s.i===0);
  if(step==='start'){host.innerHTML=`<div class="wz-start"><div class="wz-art"><svg class="wz-mark" aria-hidden="true"><use href="#klb-mark"/></svg><span class="wz-pill p1">✓ Безопасные сделки</span><span class="wz-pill p2">Комиссия всего 5%</span><span class="wz-pill p3">Вывод на карту и СБП</span></div><h3 class="wz-hero">Зарабатывай на любимых играх и приложениях</h3><p class="wz-sub">Монетизируй игровые предметы, аккаунты, донат и цифровые товары в одном месте</p><button type="button" class="wz-next" data-act="next">Начать продажу</button></div>`;return}
  const pct=Math.round(s.i/(WZ_STEPS.length-1)*100);
  const title=step==='photo'?`Фото ${s.file?1:0}/1`:WZ_TITLES[step];
  const chip=root&&s.i>=2?`<div class="wz-chip" data-root-category="${esc(root.slug)}"><span class="cat-icon${root.image?' has-img':''}">${catIconHtml(root)}</span><div><b>${esc(root.name)}</b>${s.sub&&s.i>2?`<small>${esc(catalogSubcategoryName(root.slug,s.sub))}</small>`:''}</div><em class="wz-fee">5%</em></div>`:'';
  let body='';
  if(step==='root'){body=`<label class="wz-search"><span>⌕</span><input id="wzSearch" type="search" placeholder="Поиск игр и приложений" autocomplete="off"></label><div class="category-list wz-grid" id="wzGrid">${KLB_CATALOG_CATEGORIES.map(c=>`<button type="button" class="category${s.root===c.slug?' active':''}" data-root-category="${esc(c.slug)}" data-wz-root="${esc(c.slug)}" data-name="${esc(c.name.toLowerCase())}"><span class="cat-icon${c.image?' has-img':''}">${catIconHtml(c)}</span><span class="category-copy"><b>${esc(c.name)}</b></span></button>`).join('')}</div>`}
  else if(step==='sub'){body=`<div class="wz-list">${root.subs.map(([slug,label])=>`<button type="button" class="wz-row" data-sub="${esc(slug)}"><span class="wz-rt">${esc(label)}</span><em class="wz-fee">5%</em><i class="wz-radio${s.sub===slug?' on':''}"></i></button>`).join('')}</div>`}
  else if(step==='method'){body=`<div class="wz-list">${WZ_METHODS.map(([n,h])=>`<button type="button" class="wz-row two" data-method="${esc(n)}"><span class="wz-rt">${esc(n)}<small>${esc(h)}</small></span><em class="wz-fee">5%</em><i class="wz-radio${s.method===n?' on':''}"></i></button>`).join('')}</div>`}
  else if(step==='chars'){body=`${WZ_GAME_ROOTS.includes(s.root)?`<h4 class="wz-gh">Платформа</h4><div class="wz-chips">${WZ_PLATFORMS.map(p=>`<button type="button" class="wz-chipbtn${s.plat===p?' on':''}" data-plat="${esc(p)}">${esc(p)}</button>`).join('')}</div>`:''}<h4 class="wz-gh">Регион</h4><div class="wz-chips">${WZ_REGIONS.map(p=>`<button type="button" class="wz-chipbtn${s.region===p?' on':''}" data-region="${esc(p)}">${esc(p)}</button>`).join('')}</div><p class="wz-hint">Необязательно, но так покупатели быстрее находят нужный товар.</p>`}
  else if(step==='photo'){body=s.preview?`<div class="wz-prev"><img src="${esc(s.preview)}" alt=""><button type="button" class="wz-ghost" data-act="rmphoto">Удалить фото</button></div>`:`<label class="wz-drop"><input type="file" id="wzFile" accept="image/*" hidden><span class="wz-up">⇪</span><b>Загрузить</b></label><p class="wz-hint">Загрузите фото 4:3. Без фото в каталоге будет заглушка.</p>`}
  else if(step==='about'){body=`<input class="wz-input" id="wzTitle" maxlength="100" placeholder="Название товара" value="${esc(s.title)}"><textarea class="wz-input" id="wzDesc" rows="8" maxlength="2800" placeholder="Описание товара">${esc(s.desc)}</textarea><p class="wz-hint">Опишите, что получит покупатель и как проходит выдача.</p><div class="klb-auto"><button type="button" class="klb-sw${s.auto?' on':''}" data-auto-toggle="1" aria-pressed="${s.auto?'true':'false'}"><i></i></button><div><b>⚡ Автовыдача товара</b><small>Ключи выдаются покупателю сами сразу после оплаты</small></div></div>${s.auto?`<textarea class="wz-input" id="wzKeys" rows="6" placeholder="Ключ 1&#10;Ключ 2&#10;Ключ 3" spellcheck="false">${esc(s.keys)}</textarea><p class="wz-hint">По одному ключу в строке. 1-я покупка получит ключ 1, 2-я — ключ 2 и так далее. Ключи не повторяются. Ключей: <b id="wzKeyCount">${klbKeyList(s.keys).length}</b> (максимум 30).</p>`:''}`}
  else if(step==='price'){const p=Number(s.price)||0;body=`<div class="wz-price"><label><small>Цена товара</small><input id="wzPrice" inputmode="numeric" placeholder="0" value="${esc(s.price)}"></label><i>⇄</i><label><small>Доход</small><input id="wzIncome" inputmode="decimal" placeholder="0" value="${p?esc(String(wzRound(p*(1-WZ_FEE)))):''}"></label></div><p class="wz-hint">Платёж 5%</p>${s.auto?`<p class="wz-hint">⚡ Автовыдача: в наличии ${klbKeyList(s.keys).length} шт. (по числу ключей)</p>`:`<label class="wz-stock"><small>Количество в наличии (1–30)</small><input id="wzStock" type="number" min="1" max="30" step="1" value="${esc(s.stock)}"></label>`}`}
  else if(step==='data'){body=`<div class="wz-card"><b>📦 Способ передачи</b><span>${esc(s.method||'—')}</span></div><div class="wz-card"><b>🔒 Данные защищены</b><span>Логины, пароли и коды передаются только в чате сделки, публично они не показываются.</span></div><h4 class="wz-gh">Покупатель укажет после оплаты</h4><div class="wz-chips">${WZ_NEEDS.map(n=>`<button type="button" class="wz-chipbtn${s.needs.includes(n)?' on':''}" data-need="${esc(n)}">${esc(n)}</button>`).join('')}</div><h4 class="wz-gh">ℹ️ Инструкция после продажи</h4><ul class="wz-rules"><li><b>Удержание средств:</b> оплата удерживается на стороне площадки до подтверждения получения покупателем.</li><li><b>Выполнение заказа:</b> откройте чат сделки и выдайте товар. После выдачи нажмите «Подтвердить выполнение заказа».</li><li><b>Проверка товара:</b> покупатель подтверждает получение — после этого вам начисляется оплата за вычетом 5%.</li><li><b>Решение проблем:</b> если у покупателя возникла проблема, в сделку вмешивается администрация.</li></ul><p class="wz-warn">❗ Запрещено: нажимать «Подтвердить выполнение заказа» до того, как покупатель получил товар; вести переписку за пределами KLB STORE; просить оплату на прямые реквизиты; отправлять подозрительные ссылки. За нарушения профиль блокируется.</p>`}
  host.innerHTML=`<div class="wz-head"><button type="button" class="wz-back" data-act="back" aria-label="Назад">←</button><b>${esc(title)}</b><span></span></div><div class="wz-bar"><i style="width:${pct}%"></i></div>${chip}<div class="wz-body">${body}</div>${step==='root'?'':`<div class="wz-foot"><p class="wz-err" role="alert">${esc(s.err||'')}</p><button type="button" class="wz-next" id="wzNext" data-act="next" ${wzOk()&&!s.busy?'':'disabled'}>${s.busy?'Отправляем…':last?'Отправить на модерацию':'Далее'}</button></div>`}`;
}
async function wzSubmit(){
  const s=wz;s.busy=true;s.err='';wzRender();
  try{
    let image_url='';if(s.file){if(s.file.size>1500000)throw new Error('Изображение слишком большое. Максимум 1,5 МБ');image_url=await SB.uploadImage(s.file)}
    const facts=[s.method?'Способ передачи: '+s.method:'',s.plat?'Платформа: '+s.plat:'',s.region?'Регион: '+s.region:''].filter(Boolean).join(' · ');
    const v={title:s.title.trim(),description:(s.desc.trim()+(facts?'\n\n'+facts:'')).slice(0,3000),category:legacyListingKind(s.sub),catalog_category:s.root,catalog_subcategory:s.sub,price:Number(s.price),stock:s.auto?klbKeyList(s.keys).length:Number(s.stock),meta:{method:s.method,platform:s.plat,region:s.region,buyer_needs:s.needs}};
    if(image_url)v.image_url=image_url;
    const saved=await SB.createListing(v);
    if(!saved?.id)throw new Error('Сервер не подтвердил сохранение объявления.');
    if(saved.status&&saved.status!=='pending')throw new Error('Объявление сохранено, но сервер присвоил неожиданный статус: '+saved.status);
    let keyErr='';if(s.auto){try{await SB.saveListingKeys(saved.id,klbKeyList(s.keys).join('\n'),true)}catch(e2){keyErr=' Ключи не сохранились: '+SB.ruError(e2)+'. Добавьте их в «Мои объявления» → «Автовыдача».'}}
    wz=null;closeModal();notify((current?.role==='admin'?'Объявление KLB STORE отправлено на модерацию':'Объявление отправлено на модерацию')+keyErr);
  }catch(e){s.busy=false;s.err='Не удалось отправить объявление: '+SB.ruError(e);wzRender()}
}
function listingWizard(){
  wz={i:0,root:'',sub:'',method:'',plat:'',region:'',file:null,preview:'',title:'',desc:'',price:'',stock:1,auto:false,keys:'',needs:[],busy:false,err:''};
  modal('Новое объявление','<div class="wz" id="wz"></div>');
  const panel=document.querySelector('#appModal .app-modal');if(panel)panel.classList.add('wz-modal');
  const host=$('#wz');
  const go=d=>{const s=wz;if(d>0){if(!wzOk())return;if(s.i===WZ_STEPS.length-1){wzSubmit();return}s.i++}else{if(s.i===0){closeModal();return}s.i--}s.err='';wzRender();host.scrollIntoView({block:'start'})};
  const upd=()=>{const b=$('#wzNext');if(b)b.disabled=!wzOk()||wz.busy};
  host.addEventListener('click',e=>{
    const t=e.target.closest('button,label');if(!t||!wz||wz.busy)return;const s=wz;
    if(t.dataset.act==='next')return go(1);
    if(t.dataset.act==='back')return go(-1);
    if(t.dataset.act==='rmphoto'){if(s.preview)URL.revokeObjectURL(s.preview);s.file=null;s.preview='';return wzRender()}
    if(t.dataset.wzRoot){if(s.root!==t.dataset.wzRoot){s.root=t.dataset.wzRoot;s.sub='';s.plat=''}s.i=2;s.err='';return wzRender()}
    if(t.dataset.sub){s.sub=t.dataset.sub;return wzRender()}
    if(t.dataset.method){s.method=t.dataset.method;return wzRender()}
    if(t.dataset.plat){s.plat=s.plat===t.dataset.plat?'':t.dataset.plat;return wzRender()}
    if(t.dataset.region){s.region=s.region===t.dataset.region?'':t.dataset.region;return wzRender()}
    if(t.dataset.autoToggle){s.auto=!s.auto;return wzRender()}
    if(t.dataset.need){const n=t.dataset.need;s.needs=s.needs.includes(n)?s.needs.filter(x=>x!==n):[...s.needs,n];return wzRender()}
  });
  host.addEventListener('input',e=>{
    const s=wz,id=e.target.id;if(!s)return;
    if(id==='wzSearch'){const q=e.target.value.trim().toLowerCase();host.querySelectorAll('#wzGrid [data-name]').forEach(b=>{b.hidden=q&&!b.dataset.name.includes(q)})}
    else if(id==='wzTitle'){s.title=e.target.value;upd()}
    else if(id==='wzDesc'){s.desc=e.target.value;upd()}
    else if(id==='wzKeys'){s.keys=e.target.value;const c=$('#wzKeyCount');if(c)c.textContent=klbKeyList(s.keys).length;upd()}
    else if(id==='wzStock'){s.stock=e.target.value;upd()}
    else if(id==='wzPrice'){const clean=e.target.value.replace(/[^\d]/g,'');if(clean!==e.target.value)e.target.value=clean;s.price=clean;const inc=$('#wzIncome');if(inc)inc.value=clean?String(wzRound(Number(clean)*(1-WZ_FEE))):'';upd()}
    else if(id==='wzIncome'){const n=Number(String(e.target.value).replace(',','.'));if(n>0){const p=Math.ceil(n/(1-WZ_FEE)-1e-9);s.price=String(p)}else s.price='';const pr=$('#wzPrice');if(pr)pr.value=s.price;upd()}
  });
  host.addEventListener('change',async e=>{
    if(e.target.id!=='wzFile'||!wz)return;const f=e.target.files&&e.target.files[0];if(!f)return;
    try{const c=await wzCompress(f);if(wz.preview)URL.revokeObjectURL(wz.preview);wz.file=c;wz.preview=URL.createObjectURL(c);wz.err='';wzRender()}catch(err){wz.err=err.message||'Не удалось обработать изображение';wzRender()}
  });
  wzRender();
}
function openPromoActivationDialog(){
  modal('Активировать промокод',`<p class="modal-lead">Введи промокод, который создала администрация KLB STORE. После активации скидка применится к следующей покупке с баланса.</p><form id="marketplacePromoForm" class="modal-form"><label>Промокод<input name="code" maxlength=32 minlength=3 pattern="[A-Za-z0-9_-]{3,32}" autocomplete="off" required placeholder="Например, KLB10" style="text-transform:uppercase"></label><p class="form-error" id="marketplacePromoError"></p><button class="primary-action" type="submit">Активировать</button></form><p class="modal-lead">Один активный промокод на аккаунт. Он будет использован один раз при следующей успешной оплате. Один и тот же код нельзя применить повторно на этом аккаунте.</p>`);
  $('#marketplacePromoForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),code=form.elements.code.value.trim().toUpperCase();button.disabled=true;try{const result=await SB.activateMarketplacePromo(code);notify(`Промокод ${result.code} активирован!`);await showProfile()}catch(err){$('#marketplacePromoError').textContent=SB.ruError(err);button.disabled=false}};
}

async function showProfile(){
  if(!current)return;
  if(window.KLBPages&&window.KLBPages.enter)window.KLBPages.enter('profile');
  if(SB)await refreshWallet();
  if(!SB){
    const orders=read(ORDERS,[]).filter(o=>o.buyerId===current.id),done=orders.filter(o=>o.status==='Завершён'),spent=done.reduce((n,o)=>n+Number(o.price||0),0),seller=read(SELLERS,[]).find(s=>s.userId===current.id);
    modal('Мой профиль',`<div class="funpay-profile-shell"><div class="profile-card"><div class="profile-avatar-large">${esc(current.username[0].toUpperCase())}</div><div><h3>${esc(current.username)}</h3><span class="profile-role">${current.role==='admin'?'Администратор':current.role==='seller'?'Продавец':current.moderator_level?'Модератор':'Пользователь'}</span></div></div><div class="profile-stats"><div><b>${orders.length}</b><span>Всего сделок</span></div><div><b>${done.length}</b><span>Завершено</span></div><div><b>${spent.toLocaleString('ru-RU')} ₽</b><span>Покупки</span></div></div><p>${esc(seller?.description||'Описание профиля пока не заполнено.')}</p><div class="modal-actions"><button class="primary-action" id="profileDeals">Мои сделки</button></div>`);
    $('#profileDeals').onclick=showDeals;return;
  }
  try{
    const data=await SB.profileDetails(current.id),p=data.profile,st=data.stats||{};
    const activePromo=await SB.myActiveMarketplacePromo();
    let partnerDashboard=null;try{partnerDashboard=await SB.partnerDashboard()}catch(err){console.warn('KLB partner dashboard is unavailable:',err)}
    const profileRole=p.role==='admin'?(partnerDashboard?.partner?'Администратор · Партнёр':'Администратор'):partnerDashboard?.partner?'Партнёр':(p.role==='seller'?'Продавец':Number(p.moderator_level||0)>0?'Модератор':'Пользователь');
    modal(`Профиль ${esc(p.username)}`,`<div class="funpay-profile-shell pk-profile"><button type="button" class="pk-wallet" id="pkWallet"><span class="pk-wico"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3.5" fill="#3d63ff"/><circle cx="17" cy="12" r="1.7" fill="#fff"/></svg></span><b>${(wallet(current.id)+walletBonusBal).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})} ₽</b><i>›</i></button><div class="pk-user">${pkAva(p.username,'big')}<div class="pk-uinfo"><h3>${esc(p.username)}</h3><div class="pk-rate">${pkStars(st.average_rating)}<b>${Number(st.average_rating||0).toFixed(1)}</b><a href="#" id="pkReviews">${Number(st.reviews_count||0)} ${pkPlural(Number(st.reviews_count||0),['отзыв','отзыва','отзывов'])}</a></div><small>на KLB STORE с ${pkSince(p.created_at)}</small>${pkPresence({online:true})}<span class="profile-role">${esc(profileRole)}</span></div></div><div class="pk-pills"><button type="button" class="on" data-pk="profile">Профиль</button><button type="button" data-pk="purchases">Покупки</button>${(p.role==='seller'||p.role==='admin')?'<button type="button" data-pk="sales">Продажи</button><button type="button" data-pk="listings">Мои товары</button>':''}<button type="button" data-pk="chats">Чаты</button></div><h3 class="pk-h">Настройки профиля</h3><form id="profileUsernameForm" class="profile-username-form"><label>Никнейм и логин<input name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" required value="${esc(p.username)}"></label><button class="secondary-action" type="submit">Изменить ник и логин</button><small>После сохранения вход по старому нику перестанет работать.</small></form><div class="profile-stats"><div><b>${Number(st.completed_purchases||0)}</b><span>Покупки завершены</span></div><div><b>${Number(st.completed_sales||0)}</b><span>Продажи завершены</span></div><div><b>${Number(st.average_rating||0).toFixed(2)} ★</b><span>Рейтинг · ${Number(st.reviews_count||0)} отзывов</span></div></div><form id="profileBioForm" class="modal-form"><label>О себе / описание профиля<textarea name="bio" maxlength="1000" rows="4" placeholder="Расскажи о себе, товарах или услугах">${esc(p.bio||'')}</textarea></label><p class="form-error" id="profileBioError"></p><button class="primary-action" type="submit">Сохранить описание</button></form><section class="profile-promo-card"><div><b>Промокоды KLB STORE</b><p>Активируй код здесь — скидка автоматически применится к следующей покупке с баланса.</p></div>${activePromo?`<div class="profile-promo-active">Активирован: <b>${esc(activePromo.code)}</b> · ${activePromo.discount_type==='percent'?`${Number(activePromo.discount_value)}%`:`${Number(activePromo.discount_value).toLocaleString('ru-RU')} ₽`} скидки</div>`:'<div class="profile-promo-inactive">Промокод пока не активирован</div>'}<div class="profile-promo-actions"><button class="secondary-action" id="profilePromoActivate">${activePromo?'Заменить промокод':'Активировать промокод'}</button>${activePromo?'<button class="text-btn" id="profilePromoDeactivate">Снять промокод</button>':''}</div></section>${partnerDashboard?.partner?`<section class="partner-profile-card"><div><b>Партнёрская программа KLB STORE</b><p>Твой промокод, скидка покупателя, комиссия и статистика продаж.</p></div><button class="secondary-action" id="profilePartnerDashboard">Для партнёров</button></section>`:''}<div class="profile-details"><p><b>На KLB STORE с:</b> ${new Date(p.created_at).toLocaleDateString('ru-RU')}</p><p><b>Статус:</b> ${p.status==='blocked'?'Заблокирован':'Активен'}</p><p><b>Обычный баланс:</b> ${wallet(current.id).toLocaleString('ru-RU')} ₽</p>${SB?`<p><b>Бонусный баланс (только на покупки):</b> ${walletBonusBal.toLocaleString('ru-RU')} ₽</p>`:''}<button class="secondary-action" id="profileWalletOpen">Управление балансом</button><button class="secondary-action" id="profileTelegramConnect">${window.KLB_TELEGRAM_LINKED_IN_MINIAPP?'Telegram подключён':'Привязать Telegram'}</button></div><h3 class="section-subtitle">Последние отзывы</h3>${data.reviews.length?`<div class="review-list">${data.reviews.slice(0,5).map(r=>`<article class="review-item"><b>${esc(r.reviewer)} · ${'★'.repeat(Number(r.rating))}${'☆'.repeat(5-Number(r.rating))}</b><p>${esc(r.comment||'Без комментария')}</p><small>${new Date(r.created_at).toLocaleDateString('ru-RU')}</small></article>`).join('')}</div>`:'<p class="modal-lead">Отзывов пока нет.</p>'}<div class="modal-actions"><button class="primary-action" id="profileDeals">Мои сделки</button><button class="secondary-action" id="profileWallet">Кошелёк</button>${current.role==='seller'?'<button class="secondary-action" id="profileSeller">Панель продавца</button>':''}${current.role==='admin'?'<button class="secondary-action" id="profileStore">Объявления KLB STORE</button>':''}${(current.role==='admin'||Number(current.moderator_level||0)>0)?'<button class="secondary-action" id="profileAdmin">Админ-панель</button>':''}</div></div>`);
    $('#pkWallet').onclick=()=>walletDialog();
    $('#pkReviews').onclick=e=>{e.preventDefault();showPublicProfile(current.id)};
    document.querySelectorAll('#appModal [data-pk],#pageView [data-pk]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.pk;if(k==='purchases')showDeals();else if(k==='sales'||k==='listings')sellerDashboard();else if(k==='chats')openChats()}));
    $('#profileUsernameForm').onsubmit=async e=>{e.preventDefault();const field=e.currentTarget.elements.username,button=e.currentTarget.querySelector('button'),name=field.value.trim();button.disabled=true;try{await SB.updateMyUsername(name);current.username=name;refreshHeader();notify('Никнейм и логин изменены');await showProfile()}catch(err){notify(SB.ruError(err));button.disabled=false}};
    $('#profileTelegramConnect').onclick=async()=>{if(window.KLB_TELEGRAM_LINKED_IN_MINIAPP){notify('Telegram подключён к этому аккаунту.');return}try{const code=await SB.createTelegramLinkCode(),bot=(window.KLB_SUPABASE_CONFIG?.telegramBotUsername||'').replace(/^@/,'' );if(!bot||bot==='YOUR_BOT_USERNAME'){modal('Привязка Telegram',`<p class="modal-lead">Сначала укажи публичный username бота в supabase-config.js.</p><p>Код для привязки: <b>${esc(code)}</b></p>`);return}const link=`https://t.me/${bot}?start=${encodeURIComponent(code)}`;modal('Привязка Telegram',`<p class="modal-lead">Открой бота и нажми Start. После этого бот сможет присылать уведомления о новых заказах.</p><a class="primary-action telegram-connect-link" href="${link}" target="_blank" rel="noopener">Открыть Telegram-бота</a><p>Код действует 15 минут.</p>`)}catch(err){notify(SB.ruError(err))}};
    $('#profileBioForm').onsubmit=async e=>{e.preventDefault();const field=e.currentTarget.elements.bio,btn=e.currentTarget.querySelector('button');btn.disabled=true;try{await SB.updateMyBio(field.value);notify('Описание профиля сохранено');await showProfile()}catch(err){$('#profileBioError').textContent=SB.ruError(err);btn.disabled=false}};
    $('#profilePromoActivate').onclick=openPromoActivationDialog;
    if($('#profilePartnerDashboard'))$('#profilePartnerDashboard').onclick=showPartnerDashboard;
    if($('#profilePromoDeactivate'))$('#profilePromoDeactivate').onclick=async()=>{const b=$('#profilePromoDeactivate');b.disabled=true;try{await SB.deactivateMarketplacePromo();notify('Промокод снят');await showProfile()}catch(err){notify(SB.ruError(err));b.disabled=false}};
    $('#profileDeals').onclick=showDeals;$('#profileWallet').onclick=walletDialog;$('#profileWalletOpen').onclick=walletDialog;$('#profileSeller')?.addEventListener('click',sellerDashboard);$('#profileStore')?.addEventListener('click',sellerDashboard);if($('#profileAdmin'))$('#profileAdmin').onclick=()=>location.href='admin-login.html';
  }catch(e){modal('Мой профиль',`<p class="form-error">${esc(SB.ruError(e))}</p>`)}
}
async function showPartnerDashboard(){
  if(!SB||!current)return;
  try{
    const data=await SB.partnerDashboard();
    if(!data?.partner){notify('Партнёрский кабинет недоступен для этого аккаунта');return}
    const promo=data.promo||{},stats=data.stats||{},recent=data.recent_earnings||[];
    const typeLabels={youtube:'YouTuber',streamer:'Стример',blogger:'Блогер',influencer:'Инфлюенсер',creator:'Автор контента',other:'Партнёр'};
    const expiration=promo.expires_at?new Date(promo.expires_at).toLocaleDateString('ru-RU'):'Без срока';
    modal('Для партнёров',`<div class="partner-dashboard-shell">
      <section class="partner-dashboard-hero"><div><span class="partner-eyebrow">ПАРТНЁР KLB STORE</span><h3>${esc(promo.promo_name||promo.code||'Твой промокод')}</h3><span>${esc(typeLabels[data.partner.type]||data.partner.type||'Партнёр')}</span></div><span class="partner-active-state ${promo.is_active?'is-active':'is-inactive'}">${promo.is_active?'РАБОТАЕТ':'ОТКЛЮЧЁН'}</span></section>
      ${promo.code?`<section class="partner-code-card"><small>ТВОЙ ПРОМОКОД</small><div class="partner-code-row"><b>${esc(promo.code)}</b><button type="button" class="secondary-action" id="copyPartnerCode">Копировать</button></div><div class="partner-rates"><span>Покупателю: <b>${Number(promo.discount_percent||0)}% скидки</b></span><span>Тебе: <b>${Number(promo.commission_percent||0)}% комиссии</b></span><span>Срок: <b>${expiration}</b></span></div></section>`:'<p class="modal-lead">Администрация ещё не выдала тебе промокод. Обратись к создателю KLB STORE.</p>'}
      <div class="partner-stats-grid"><article><b>${Number(stats.code_uses||0)}</b><span>Использований промокода</span></article><article><b>${Number(stats.completed_orders||0)}</b><span>Завершённых заказов</span></article><article><b>${Number(stats.buyers_count||0)}</b><span>Покупателей</span></article><article><b>${Number(stats.spent_amount||0).toLocaleString('ru-RU')} ₽</b><span>Потрачено покупателями</span></article><article class="partner-earnings-stat"><b>${Number(stats.earned_amount||0).toLocaleString('ru-RU')} ₽</b><span>Заработано по завершённым сделкам</span></article><article><b>${Number(stats.credited_amount||0).toLocaleString('ru-RU')} ₽</b><span>Фактически зачислено на баланс</span></article><article><b>${Number(stats.outstanding_debt||0).toLocaleString('ru-RU')} ₽</b><span>Непогашенный долг по спорам</span></article></div>
      <p class="partner-dashboard-note">Комиссия начисляется на твой баланс после того, как покупатель подтвердит получение товара или услуги. Процент рассчитывается от исходной цены заказа до скидки.</p>
      <h3 class="section-subtitle">Последние начисления</h3>
      ${recent.length?`<div class="partner-earnings-list">${recent.map(r=>`<article><div><b>${esc(r.code||promo.code||'Промокод')}</b><small>${new Date(r.created_at).toLocaleDateString('ru-RU')} · Заказ ${esc(String(r.order_id||'').slice(0,8))}</small></div><strong class="${r.status==='reversed'?'partner-reversed':''}">${r.status==='reversed'?'Отменено':`+${Number(r.credited_amount||r.commission_amount||0).toLocaleString('ru-RU')} ₽`}</strong></article>`).join('')}</div>`:'<p class="modal-lead">Начислений пока нет. Первое появится после завершённой покупки по твоему промокоду.</p>'}
    </div>`);
    if(promo.code&&$('#copyPartnerCode'))$('#copyPartnerCode').onclick=async()=>{try{await navigator.clipboard.writeText(promo.code);notify('Промокод скопирован')}catch{notify('Не удалось скопировать промокод')}};
  }catch(err){modal('Для партнёров',`<p class="form-error">${esc(SB.ruError(err))}</p>`)}
}

async function showPublicProfile(userId,chatId=null){
  if(!SB||!userId)return;
  try{
    const data=await SB.profileDetails(userId),p=data.profile,st=data.stats||{};
    const rv=data.reviews||[],avg=Number(st.average_rating||0),cnt=Number(st.reviews_count||rv.length||0);
    modal(`Профиль ${esc(p.username)}`,`<div class="funpay-profile-shell public-profile-shell pk-profile"><div class="pk-user">${pkAva(p.username,'big')}<div class="pk-uinfo"><h3>${esc(p.username)}</h3><div class="pk-rate">${pkStars(avg)}<b>${avg.toFixed(1)}</b><span class="pk-link">${cnt} ${pkPlural(cnt,['отзыв','отзыва','отзывов'])}</span></div><small>на KLB STORE с ${pkSince(p.created_at)}</small>${pkPresence(data.presence)}<span class="profile-role">${p.role==='admin'?'Администратор':p.role==='seller'?'Продавец':Number(p.moderator_level||0)>0?'Модератор':'Покупатель'}</span></div></div><div class="pk-stats3"><div><b>${Number(st.completed_purchases||0)}</b><span>Покупки</span></div><div><b>${Number(st.completed_sales||0)}</b><span>Продажи</span></div></div>${p.bio?`<section class="profile-public-bio"><b>Описание</b><p>${esc(p.bio)}</p></section>`:''}<h3 class="pk-h">Отзывы</h3><div class="pk-rating"><strong>${avg.toFixed(1)}</strong><div>${pkStars(avg).replace('pk-stars','pk-stars big')}<small>${cnt} ${pkPlural(cnt,['отзыв','отзыва','отзывов'])}</small></div></div><p class="pk-note">Все отзывы оставлены после покупки товаров ${pkVerified}</p><div class="pk-filter"><div class="pk-fstars" id="pkFStars">${[1,2,3,4,5].map(n=>`<button type="button" data-star="${n}" aria-label="${n} из 5">★</button>`).join('')}</div><button type="button" class="pk-sort" id="pkSort">Сначала новые ⌄</button></div>${rv.length?`<div class="pk-reviews" id="pkReviewList">${rv.map(r=>`<article class="pk-review" data-r="${Number(r.rating)}" data-t="${new Date(r.created_at).getTime()||0}"><div class="pk-rhead">${pkAva(r.reviewer,'sm')}<div class="pk-rwho"><b>${esc(r.reviewer)}</b>${pkStars(r.rating)}</div><time>${esc(pkLong(r.created_at))}</time></div><p>${esc(r.comment||'Без комментария')}</p>${r.listing_title?`<div class="pk-rprod">${r.listing_image?`<img src="${esc(r.listing_image)}" alt="" loading="lazy">`:''}<div><b>${r.listing_price!=null?Number(r.listing_price).toLocaleString('ru-RU')+' ₽':''}</b><span>${esc(r.listing_title)}</span></div></div>`:''}</article>`).join('')}</div>`:'<p class="modal-lead">Отзывы пока не оставляли.</p>'}<div class="modal-actions">${current&&current.id!==userId?'<button class="primary-action" id="publicProfileReport">Пожаловаться на пользователя</button>':''}${chatId?'<button class="secondary-action" id="publicProfileBack">Вернуться в чат</button>':''}</div></div>`);
    (()=>{const list=$('#pkReviewList');if(!list)return;let star=0,desc=true;const apply=()=>{const items=[...list.children].sort((x,y)=>desc?y.dataset.t-x.dataset.t:x.dataset.t-y.dataset.t);items.forEach(i=>{list.appendChild(i);i.hidden=!!star&&Number(i.dataset.r)!==star});$('#pkSort').textContent=(desc?'Сначала новые':'Сначала старые')+' ⌄';document.querySelectorAll('#pkFStars [data-star]').forEach(b=>b.classList.toggle('on',star>0&&Number(b.dataset.star)<=star))};$('#pkSort').onclick=()=>{desc=!desc;apply()};document.querySelectorAll('#pkFStars [data-star]').forEach(b=>b.onclick=()=>{const n=Number(b.dataset.star);star=star===n?0:n;apply()})})();
    if($('#publicProfileReport'))$('#publicProfileReport').onclick=()=>openAccountReport(userId,p.username,chatId);
    if($('#publicProfileBack'))$('#publicProfileBack').onclick=()=>openChats(chatId);
  }catch(e){modal('Профиль пользователя',`<p class="form-error">${esc(SB.ruError(e))}</p>`)}
}
function openAccountReport(targetUserId,targetUsername,chatId=null){
  modal('Жалоба на пользователя',`<p class="modal-lead">Жалоба на <b>${esc(targetUsername||'пользователя')}</b> попадёт администрации KLB STORE. Опиши нарушение и приложи скриншот, если он есть.</p><form id="accountReportForm" class="modal-form"><label>Описание жалобы<textarea name="description" minlength="10" maxlength="2000" rows="5" required placeholder="Что произошло? Укажи подробности."></textarea></label><label>Скриншот (PNG, JPG или WEBP, до 5 МБ)<input name="evidence" type="file" accept="image/png,image/jpeg,image/webp"></label><p class="form-error" id="accountReportError"></p><button class="primary-action" type="submit">Отправить жалобу</button></form>`);
  $('#accountReportForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,btn=form.querySelector('button'),err=$('#accountReportError');btn.disabled=true;try{let path=null;const file=form.elements.evidence.files[0];if(file)path=await SB.uploadModerationEvidence(file);await SB.createAccountReport(targetUserId,form.elements.description.value,path,chatId);notify('Жалоба отправлена администрации');if(chatId)await openChats(chatId);else modal('Жалоба отправлена','<p class="modal-lead">Спасибо. Администрация рассмотрит обращение.</p>')}catch(ex){err.textContent=SB.ruError(ex);btn.disabled=false}};
}
function openReviewDialog(orderId,chatId){
  modal('Оставить отзыв',`<p class="modal-lead">Оцени продавца после получения товара или выполнения услуги.</p><form id="marketplaceReviewForm" class="modal-form"><label>Оценка<select name="rating" required><option value="5">5 — Отлично</option><option value="4">4 — Хорошо</option><option value="3">3 — Нормально</option><option value="2">2 — Плохо</option><option value="1">1 — Очень плохо</option></select></label><label>Комментарий<textarea name="comment" rows="4" maxlength="1500" placeholder="Поделись впечатлениями (необязательно)"></textarea></label><p class="form-error" id="reviewError"></p><button class="primary-action" type="submit">Опубликовать отзыв</button></form>`);
  $('#marketplaceReviewForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,btn=form.querySelector('button');btn.disabled=true;try{await SB.createReview(orderId,Number(form.elements.rating.value),form.elements.comment.value);notify('Спасибо за отзыв!');await openChats(chatId)}catch(ex){$('#reviewError').textContent=SB.ruError(ex);btn.disabled=false}};
}
function openDisputeDialog(orderId,chatId){
  modal('Оспорить заказ',`<p class="modal-lead">Опиши проблему с товаром, ключом, аккаунтом или услугой. Оплата останется в удержании либо будет возвращена по решению администрации.</p><form id="marketplaceDisputeForm" class="modal-form"><label>Причина спора<textarea name="reason" minlength="10" maxlength="2000" rows="5" required placeholder="Что именно не было передано или выполнено?"></textarea></label><label>Скриншот / доказательство (PNG, JPG или WEBP, до 5 МБ)<input name="evidence" type="file" accept="image/png,image/jpeg,image/webp"></label><p class="form-error" id="disputeError"></p><button class="primary-action" type="submit">Открыть спор</button></form>`);
  $('#marketplaceDisputeForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,btn=form.querySelector('button');btn.disabled=true;try{let path=null;const file=form.elements.evidence.files[0];if(file)path=await SB.uploadModerationEvidence(file);await SB.createDispute(orderId,form.elements.reason.value,path);notify('Спор отправлен администрации');await openChats(chatId)}catch(ex){$('#disputeError').textContent=SB.ruError(ex);btn.disabled=false}};
}
function showDeals(){if(SB&&window.KLBPages&&window.KLBPages.enter&&window.KLBPages.enter('deals')){openChats();return}const orders=read(ORDERS,[]).filter(o=>o.buyerId===current.id);modal('Мои сделки',orders.length?`<div class="deal-list">${orders.map(o=>`<article class="deal-row"><div><b>${esc(o.product)}</b><small>Заказ ${esc(o.id)} · ${esc(o.created||'')}</small></div><div class="deal-price">${Number(o.price).toLocaleString('ru-RU')} ₽<small>${esc(o.status)}</small></div></article>`).join('')}</div>`:'<div class="empty-modal">Пока сделок нет. Выбери товар в каталоге, чтобы создать тестовый заказ.</div>')}
async function showFavorites(){
  if(!current){authDialog('signup');return}
  modal('Избранное','<div id="favoritesContent" class="empty-modal">Загружаем избранное…</div>');
  try{
    let items=[];
    if(SB){
      items=await SB.myFavoriteListings();
      remoteFavoriteIds=new Set(items.map(item=>String(item.id)));
    }else{
      const ids=read(FAV,{})[current.id]||[];
      items=products.filter(item=>ids.includes(String(item.id)));
    }
    const host=$('#favoritesContent');
    if(!host)return;
    if(!items.length){host.className='empty-modal';host.textContent='В избранном пока пусто. Нажми ♡ на карточке понравившегося товара.';return}
    host.className='favorites-content';
    host.innerHTML=`<p class="favorites-count">Товары в избранном: <b>${items.length}</b></p><div class="product-grid favorites-grid">${items.map(item=>{
      const title=item.title||'Товар';
      const description=item.description||item.desc||'Цифровой товар';
      const image=item.image_url||item.image||'';
      const seller=item.seller||'';
      return `<article class="product-card"><div class="product-image"><span class="product-label">KLB</span>${image?`<img src="${esc(image)}" alt="${esc(title)}" loading="lazy">`:'<span class="placeholder-symbol">✦</span>'}</div><div class="product-info"><h3>${esc(title)}</h3><p>${esc(description)}</p>${seller?`<small class="product-seller">${seller==='KLB STORE'?'Магазин KLB STORE':`Продавец: ${esc(seller)}`}</small>`:''}<div class="product-bottom"><span class="price">${Number(item.price||0).toLocaleString('ru-RU')} ₽</span><button class="buy-button" type="button" data-favorite-buy="${esc(item.id)}">Купить</button><button class="heart-button is-favorite" type="button" data-favorite-remove="${esc(item.id)}" aria-label="Убрать из избранного">♥</button></div></div></article>`;
    }).join('')}</div>`;
    host.querySelectorAll('[data-favorite-remove]').forEach(button=>button.addEventListener('click',async()=>{
      const id=button.dataset.favoriteRemove;button.disabled=true;
      try{
        if(SB){await SB.toggleFavoriteListing(id);remoteFavoriteIds.delete(String(id))}
        else{const set=favorites();set.delete(String(id));setFavs(set)}
        notify('Товар убран из избранного');render();await showFavorites();
      }catch(error){notify(SB?SB.ruError(error):'Не удалось удалить товар');button.disabled=false}
    }));
    host.querySelectorAll('[data-favorite-buy]').forEach(button=>button.addEventListener('click',()=>{
      const item=items.find(row=>String(row.id)===String(button.dataset.favoriteBuy));
      if(!item)return;
      const product={id:item.id,title:item.title,desc:item.description||'Цифровой товар',price:Number(item.price)||0,category:item.category||'other',symbol:'✦',label:'KLB',seller:item.seller||'',image:item.image_url||''};
      if(SB){closeModal();checkoutDialog(product)}else{notify('Покупка доступна после подключения Supabase')}
    }));
  }catch(error){const host=$('#favoritesContent');if(host){host.className='form-error';host.textContent=SB?SB.ruError(error):'Не удалось загрузить избранное.'}}
}
function marketplaceStatus(status){return status==='paid'?'Ожидает выполнения продавцом':status==='seller_completed'?'Продавец подтвердил выполнение':status==='completed'?'Сделка завершена':status==='disputed'?'Открыт спор':status==='refunded'?'Средства возвращены':status}
function marketplaceItemName(category){return ({games:'игрового товара',keys:'ключа или кода',subscriptions:'подписки',accounts:'аккаунта',services:'услуги',other:'товара или услуги'})[category]||'товара или услуги'}
async function openChats(preferredChatId=null){if(!current){authDialog('login');notify('Войди в аккаунт, чтобы открыть чаты');return}if(window.KLBPages&&window.KLBPages.enterChats)window.KLBPages.enterChats();if(!SB){modal('Чаты','<div class="empty-modal">Чаты доступны после подключения Supabase.</div>');return}modal('Чаты','<div id="chatListContent" class="empty-modal">Загружаем чаты…</div>');try{await refreshWallet();const chats=await SB.myChats();const pgSplit=!!(window.KLBPages&&window.KLBPages.split&&window.KLBPages.split());if(preferredChatId&&chats.some(c=>c.id===preferredChatId)&&!pgSplit){await openChat(preferredChatId,chats);return}const host=$('#chatListContent');const supportRow=window.KLBSupport?await window.KLBSupport.chatRow():'';if(!chats.length){host.className='deal-list funpay-chat-list';host.innerHTML=supportRow+'<div class="empty-modal">Пока нет сделок. После оплаты заказа здесь появится чат с продавцом.</div>';window.KLBSupport&&window.KLBSupport.bindRow(host);return}host.className='deal-list funpay-chat-list';host.innerHTML=supportRow+chats.map(c=>{const o=c.order||{},last=c.latestMessage,nm=c.otherUsername||'Пользователь';return `<button class="chat-list-item funpay-chat-preview pk-chat" data-open-chat="${esc(c.id)}" data-role="${c.buyer_id===current.id?'buy':'sell'}" data-dispute="${c.dispute?1:0}" data-status="${esc(o.status||'')}" data-created="${esc(o.created_at||'')}" data-title="${esc(o.listing_title||'Заказ')}" data-price="${Number(o.gross_amount||0)}" data-oid="${esc(String(o.id||'').slice(0,6))}">${pkAva(nm)}<span class="chat-list-main"><span class="pk-row"><b>${esc(nm)}</b><time>${esc(pkShort(last?last.created_at:o.created_at))}</time></span><small class="chat-last-message">${last?esc(last.body):'Чат создан после оплаты'}</small><small class="pk-order">${esc(o.listing_title||'Заказ')} · ${Number(o.gross_amount||0).toLocaleString('ru-RU')} ₽ · ${esc(marketplaceStatus(o.status||''))}</small></span></button>`}).join('');host.querySelectorAll('[data-open-chat]').forEach(b=>b.onclick=()=>openChat(b.dataset.openChat,chats));window.KLBSupport&&window.KLBSupport.bindRow(host);if(window.KLBPages&&window.KLBPages.listReady)window.KLBPages.listReady(host,chats);if(pgSplit&&preferredChatId&&chats.some(c=>c.id===preferredChatId))openChat(preferredChatId,chats)}catch(e){const host=$('#chatListContent');if(host){host.className='form-error';host.textContent=SB.ruError(e)}}}
async function refreshChatLive(chatId,knownStatus){try{if(!$('#chatMessages'))return;const chats=await SB.myChats();const chat=chats.find(c=>c.id===chatId);if(!chat)return;const nextStatus=chat.order?.status||'';if(nextStatus!==knownStatus){const draft=$('#chatSendForm')?.elements.body.value||'';if(current.id===chat.seller_id&&nextStatus==='completed'){await refreshWallet();notify('Покупатель подтвердил получение. Средства зачислены на твой баланс.')}await openChat(chatId,chats);if($('#chatSendForm'))$('#chatSendForm').elements.body.value=draft;return}const messages=await SB.chatMessages(chatId);const box=$('#chatMessages');if(!box)return;const atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<90;box.innerHTML=messages.length?messages.map(m=>`<div class="chat-message ${m.sender_id===current.id?'chat-message-own':''}"><div>${esc(m.body)}</div><small>${new Date(m.created_at).toLocaleString('ru-RU')}</small></div>`).join(''):'<div class="empty-modal">Начните общение по заказу.</div>';if(atBottom)box.scrollTop=box.scrollHeight;SB.markChatRead(chatId)}catch(e){console.warn('Chat refresh:',e)}}
async function openChat(chatId,cachedChats=null){try{
const chats=cachedChats||await SB.myChats();const chat=chats.find(c=>c.id===chatId);if(!chat){notify('Чат не найден или у тебя нет доступа');return}const order=chat.order||{},messages=await SB.chatMessages(chatId),status=order.status||'',seller=current.id===chat.seller_id,buyer=current.id===chat.buyer_id,otherId=chat.otherUserId|| (seller?chat.buyer_id:chat.seller_id);let action='';
if(seller&&status==='paid')action='<button class="primary-action" id="sellerCompleteOrder">Подтвердить выполнение заказа</button><p class="modal-lead">После твоего подтверждения покупатель проверит получение '+esc(marketplaceItemName(order.listing_category))+' . Деньги поступят тебе только после его подтверждения.</p>';
else if(buyer&&status==='seller_completed')action='<button class="primary-action" id="buyerConfirmOrder">Подтверждаю получение '+esc(marketplaceItemName(order.listing_category))+'</button><p class="modal-lead">Подтверждай только после фактического получения. После этого продавцу будет начислена оплата за вычетом комиссии 5%.</p>';
else if(status==='completed')action='<p class="chat-complete-note">✓ Сделка завершена. Продавцу начислено '+Number(order.seller_net||0).toLocaleString('ru-RU')+' ₽ после комиссии 5%.</p>';
else if(buyer&&status==='paid')action='<p class="modal-lead">Оплата получена площадкой и удерживается до подтверждения выполнения продавцом.</p>';
else if(seller&&status==='seller_completed')action='<p class="modal-lead">Ожидаем подтверждения получения от покупателя. Оплата пока удерживается.</p>';
else if(status==='refunded')action='<p class="chat-complete-note">Сделка закрыта, средства возвращены покупателю. Комиссия не удерживалась.</p>';
if(chat.dispute?.status==='open')action+='<p class="chat-dispute-note">⚑ Спор открыт. Ожидайте решения администрации.</p>';
else if(chat.dispute?.status==='approved')action+='<p class="chat-dispute-note">Спор удовлетворён администрацией. Средства возвращены покупателю.</p>';
else if(chat.dispute?.status==='rejected')action+='<p class="chat-dispute-note">Администрация не выявила нарушений. Возврата средств нет.</p>';
if(buyer&&status==='completed'&&!chat.review)action+='<button class="secondary-action" id="chatLeaveReview">★ Оставить отзыв</button>';
else if(buyer&&chat.review)action+='<p class="modal-lead">✓ Отзыв отправлен: '+Number(chat.review.rating)+'/5</p>';
if(buyer&&['paid','seller_completed','completed'].includes(status)&&!chat.dispute)action+='<button class="secondary-action" id="chatOpenDispute">⚑ Оспорить товар / услугу</button>';
modal('Чат по заказу',`<div class="funpay-chat-shell"><div class="funpay-chat-head"><div><span class="overline">KLB STORE · ЗАКАЗ</span><h3>${esc(order.listing_title||'Заказ')}</h3><small>${esc(chat.otherUsername)} · ${esc(marketplaceStatus(status))}</small><small id="chatPresence" class="chat-presence"></small></div><div class="funpay-chat-price">${Number(order.gross_amount||0).toLocaleString('ru-RU')} ₽</div></div><div class="chat-participant-actions"><button type="button" class="secondary-action" id="chatViewProfile">Профиль ${seller?'покупателя':'продавца'} · ${esc(chat.otherUsername)}</button><button type="button" class="text-btn" id="chatReportUser">Пожаловаться</button></div><div class="chat-order-summary"><b>${esc(order.listing_title||'Заказ')}</b><span>${esc(marketplaceStatus(status))}</span><small>Сумма заказа: ${Number(order.gross_amount||0).toLocaleString('ru-RU')} ₽ · Количество: ${Number(order.quantity||1)}</small>${seller?`<small>Твоё начисление после подтверждения: ${Number(order.seller_net||0).toLocaleString('ru-RU')} ₽ (комиссия 5%: ${Number(order.commission_amount||0).toLocaleString('ru-RU')} ₽)</small>`:''}</div>${action}<div class="chat-toolbar"><span>Переписка по заказу</span><button type="button" class="text-btn" id="refreshChat">Обновить</button></div><div class="chat-messages" id="chatMessages">${messages.length?messages.map(m=>`<div class="chat-message ${m.sender_id===current.id?'chat-message-own':''}"><div>${esc(m.body)}</div><small>${new Date(m.created_at).toLocaleString('ru-RU')}</small></div>`).join(''):'<div class="empty-modal">Начните общение по заказу.</div>'}</div><form id="chatSendForm" class="chat-send-form" data-chat="${esc(chatId)}"><textarea name="body" rows="2" maxlength="4000" required placeholder="Напиши сообщение по заказу…"></textarea><button class="primary-action" type="submit">Отправить</button></form><button type="button" class="link-action" id="backToChats">← Все чаты</button></div>`);document.querySelector('#appModal .app-modal')?.classList.add('funpay-chat-modal');
const messageBox=$('#chatMessages');if(messageBox)messageBox.scrollTop=messageBox.scrollHeight;
$('#chatViewProfile').onclick=()=>showPublicProfile(otherId,chatId);
SB.markChatRead(chatId).then(()=>window.KLBUnreadPoll&&window.KLBUnreadPoll());
SB.userPresence(otherId).then(pr=>{const el=$('#chatPresence');if(el&&pr)el.innerHTML=pkPresence(pr)});
$('#chatReportUser').onclick=()=>openAccountReport(otherId,chat.otherUsername,chatId);
$('#refreshChat').onclick=()=>openChat(chatId);$('#backToChats').onclick=()=>openChats();
$('#chatSendForm').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,field=form.elements.body,button=form.querySelector('button'),body=field.value.trim();if(!body)return;button.disabled=true;try{await SB.sendChatMessage(chatId,body);await openChat(chatId)}catch(err){notify(SB.ruError(err));button.disabled=false}};
if($('#sellerCompleteOrder'))$('#sellerCompleteOrder').onclick=async()=>{const button=$('#sellerCompleteOrder');button.disabled=true;try{await SB.sellerCompleteOrder(order.id);notify('Выполнение отмечено. Ожидаем подтверждения покупателя.');await openChat(chatId)}catch(e){notify(SB.ruError(e));button.disabled=false}};
if($('#buyerConfirmOrder'))$('#buyerConfirmOrder').onclick=async()=>{if(!confirm('Подтверждаешь, что получил товар или услугу? После этого деньги будут перечислены продавцу, отменить подтверждение нельзя.'))return;const button=$('#buyerConfirmOrder');button.disabled=true;try{const result=await SB.confirmOrderReceived(order.id);await refreshWallet();notify(`Сделка завершена. Продавцу начислено ${Number(result.seller_net||0).toLocaleString('ru-RU')} ₽.`);await openChat(chatId)}catch(e){notify(SB.ruError(e));button.disabled=false}};
if((buyer||seller)&&status==='paid'&&!chat.dispute&&SB.cancelOrder){
  const shell=document.querySelector('#appModal .funpay-chat-shell')||document.querySelector('.funpay-chat-shell');
  if(shell){shell.insertAdjacentHTML('beforeend',`<div class="cancel-deal-box"><button type="button" class="danger-action" id="cancelDealBtn">✕ Отменить сделку</button><small>${seller?'Не можешь выполнить заказ? Отмени сделку — покупатель сразу получит деньги обратно, комиссия не удерживается.':'Продавец ещё не выдал товар. Отмени сделку — деньги сразу вернутся на твой баланс.'}</small></div>`);
    $('#cancelDealBtn').onclick=async()=>{if(!confirm('Отменить сделку? Деньги будут возвращены покупателю, сделка закроется. Это действие нельзя отменить.'))return;const b=$('#cancelDealBtn');b.disabled=true;try{await SB.cancelOrder(order.id);await refreshWallet();notify('Сделка отменена. Деньги возвращены покупателю.');await openChat(chatId)}catch(e){notify(SB.ruError(e));b.disabled=false}}}
}
if($('#chatLeaveReview'))$('#chatLeaveReview').onclick=()=>openReviewDialog(order.id,chatId);
if($('#chatOpenDispute'))$('#chatOpenDispute').onclick=()=>openDisputeDialog(order.id,chatId);
chatRefreshTimer=setInterval(()=>refreshChatLive(chatId,status),10000);
}catch(e){notify(SB.ruError(e))}}
function sellerApply(){if(!current){authDialog('login');notify('Войди в аккаунт, чтобы подать заявку');return}if(SB&&!sellerApply.ok){SB.myApplication().then(a=>{if(a&&a.status==='approved'){notify('Ты уже одобрен как продавец');return}if(a&&a.status==='pending'){notify('Твоя заявка уже отправлена');return}sellerApply.ok=true;sellerApply();sellerApply.ok=false}).catch(e=>notify(SB.ruError(e)));return}const existing=read(SELLERS,[]).find(s=>s.userId===current.id&&['Новая','На рассмотрении','Одобрена'].includes(s.status));if(existing){notify(existing.status==='Одобрена'?'Ты уже одобрен как продавец': 'Твоя заявка уже отправлена');return}modal('Заявка продавца',`<p class="modal-lead">Расскажи о себе. Заявка появится в админ-панели и будет рассмотрена администрацией.</p><form id="sellerForm" class="modal-form"><label>Твой никнейм на KLB STORE<input name="nickname" value="${esc(current.username)}" required maxlength="32"></label><label>Описание<textarea name="description" required minlength="20" maxlength="700" rows="4" placeholder="Расскажи о себе и опыте"></textarea></label><label>Чем будешь полезен пользователям?<textarea name="benefit" required minlength="20" maxlength="700" rows="3" placeholder="Какие товары или услуги планируешь предлагать"></textarea></label><label>Возраст<input name="age" type="number" min="18" max="120" required></label><label>Telegram username<input name="telegram" required placeholder="@username" pattern="@?[A-Za-z0-9_]{5,32}"></label><p class="form-error" id="sellerError"></p><button class="primary-action" type="submit">Отправить заявку</button></form>`);$('#sellerForm').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target),age=Number(f.get('age'));if(age<18||age>120){$('#sellerError').textContent='Возраст должен быть от 18 до 120 лет.';return}if(SB){sbSubmitSeller({nickname:f.get('nickname').trim(),description:f.get('description').trim(),benefit:f.get('benefit').trim(),age,telegram:f.get('telegram').trim().replace(/^@/,'@')});return}const list=read(SELLERS,[]);list.push({id:'S'+Date.now(),userId:current.id,name:f.get('nickname').trim(),username:current.username,description:f.get('description').trim(),benefit:f.get('benefit').trim(),age,telegram:f.get('telegram').trim().replace(/^@/,'@'),date:new Date().toLocaleString('ru-RU'),status:'Новая'});write(SELLERS,list);const ix=users.findIndex(u=>u.id===current.id);if(ix>=0){users[ix].sellerStatus='На рассмотрении';write(STORE,users)}closeModal();notify('Заявка отправлена! Администратор рассмотрит её.')});}
async function sbSubmitSeller(v){const btn=document.querySelector('#sellerForm button[type=submit]');btn.disabled=true;try{await SB.applyForSeller(v);closeModal();notify('Заявка отправлена! Администратор рассмотрит её.')}catch(e){$('#sellerError').textContent=SB.ruError(e);btn.disabled=false}}
function ensureLogin(action){if(current){action();return}authDialog('login')}
async function checkoutDialog(product){
  await refreshWallet();
  const subtotal=Number(product.price)||0;
  let activePromo=null,discount=0;
  try{activePromo=await SB.myActiveMarketplacePromo()}catch(err){console.warn('KLB promo lookup failed:',err)}
  if(activePromo){
    const value=Number(activePromo.discount_value)||0;
    if(activePromo.discount_type==='percent') discount=Math.round((subtotal*value/100+Number.EPSILON)*100)/100;
    else discount=Math.min(value,Math.max(0,subtotal-0.01));
    discount=Math.min(discount,Math.max(0,subtotal-0.01));
  }
  const payable=Math.max(0.01,Math.round((subtotal-discount+Number.EPSILON)*100)/100);
  const promoMarkup=activePromo?`<div class="checkout-promo-applied"><b>Промокод ${esc(activePromo.code)} применён</b><span>Скидка −${discount.toLocaleString('ru-RU')} ₽</span></div>`:'<p class="modal-lead">Есть промокод? Активируй его в своём профиле перед покупкой.</p>';
  const totalSpendable=walletBal+walletBonusBal;
  const bonusPart=Math.min(walletBonusBal,payable),regularPart=Math.max(0,payable-bonusPart);
  modal('Оплата заказа',`<div class="chat-order-summary"><b>${esc(product.title)}</b><span>Продавец: ${esc(product.seller||'KLB STORE')}</span>${discount?`<small>Стоимость без скидки: ${subtotal.toLocaleString('ru-RU')} ₽</small>`:''}<small>К оплате: ${payable.toLocaleString('ru-RU')} ₽</small></div>${promoMarkup}<p class="modal-lead">Сумма будет удерживаться площадкой до подтверждения получения. Сначала используются бонусные средства, затем обычный баланс. Бонусы нельзя вывести. Комиссия сервиса 5% удерживается из суммы продавца.</p><div class="checkout-balance-breakdown"><div><span>Бонусы будут использованы</span><b>${bonusPart.toLocaleString('ru-RU')} ₽</b></div><div><span>Обычный баланс будет использован</span><b>${regularPart.toLocaleString('ru-RU')} ₽</b></div><div><span>Всего доступно для покупки</span><b>${totalSpendable.toLocaleString('ru-RU')} ₽</b></div></div><p class="form-error" id="checkoutError"></p><button class="primary-action" id="confirmCheckout" ${totalSpendable<payable?'disabled':''}>Оплатить ${payable.toLocaleString('ru-RU')} ₽</button>${totalSpendable<payable?'<p class="modal-lead">Недостаточно средств. Пополни обычный баланс или получи бонус.</p><button class="secondary-action" id="checkoutTopUp">Пополнить баланс</button>':''}`);
  $('#confirmCheckout').onclick=async()=>{const btn=$('#confirmCheckout');btn.disabled=true;try{const result=await SB.createMarketplaceOrder(product.id,1,subtotal);await refreshWallet();const paid=Number(result.gross_amount??payable);notify(`Оплата ${paid.toLocaleString('ru-RU')} ₽ прошла. Чат с продавцом создан.`);await openChats(result.chat_id)}catch(e){$('#checkoutError').textContent=SB.ruError(e);btn.disabled=false}};
  if($('#checkoutTopUp'))$('#checkoutTopUp').onclick=()=>depositDialog();
}

const demoProducts=[];
if(!localStorage.getItem('klb_products_cleared_v1')){write(LISTINGS,[]);localStorage.setItem('klb_products_cleared_v1','1')}
let saved=read(LISTINGS,null),products=SB?[]:saved?saved.filter(p=>p.status==='Активно').map(p=>({id:p.id,title:p.title,desc:p.description||'Цифровой товар',price:Number(p.price)||0,category:p.category||'other',catalog_category:p.catalog_category||'other',catalog_subcategory:p.catalog_subcategory||'other',symbol:'✦',label:'KLB',seller:p.seller,image:p.image,seller_rating:Number(p.seller_rating||0),seller_review_count:Number(p.seller_review_count||0),promotion_rank:Number(p.promotion_rank||0),is_store:p.is_store||false})):demoProducts;
const grid=$('#productGrid'),search=$('#searchInput'),sort=$('#sortSelect'),empty=$('#emptyState'),favCount=$('#favoriteCount');
function favorites(){if(SB)return new Set(remoteFavoriteIds);const f=read(FAV,{});return new Set(f[current?.id||'guest']||[])}function setFavs(s){if(SB){remoteFavoriteIds=new Set(s);return}const f=read(FAV,{});f[current?.id||'guest']=[...s];write(FAV,f)}
function setCatalogContext(){
  const context=$('#categoryContext'),title=$('#catalogTitle'),overline=$('#catalogOverline'),heroTitle=$('#categoryHeroTitle'),heroDescription=$('#categoryHeroDescription'),heroMark=$('#categoryHeroMark'),tabs=$('#subcategoryTabs');
  if(!activeRootCategory){context.hidden=true;title.textContent='Товары';overline.textContent='ВИТРИНА KLB';return}
  const cat=categoryForSlug(activeRootCategory);context.hidden=false;heroTitle.textContent=cat.name;heroDescription.textContent=cat.description;heroMark.innerHTML=catIconHtml(cat);title.textContent=activeSubcategory==='all'?cat.name:catalogSubcategoryName(cat.slug,activeSubcategory);overline.textContent='КАТЕГОРИЯ KLB';
  tabs.innerHTML=`<button type="button" class="subcategory-tab ${activeSubcategory==='all'?'active':''}" data-subcategory="all">Все товары</button>${cat.subs.map(([slug,label])=>`<button type="button" class="subcategory-tab ${activeSubcategory===slug?'active':''}" data-subcategory="${slug}">${esc(label)}</button>`).join('')}`;
}
function sortCatalog(list){
  const mode=sort.value;
  if(mode==='low')return list.sort((a,b)=>Number(a.price||0)-Number(b.price||0)||organicListingCompare(a,b));
  if(mode==='high')return list.sort((a,b)=>Number(b.price||0)-Number(a.price||0)||organicListingCompare(a,b));
  if(mode==='rating')return list.sort(organicListingCompare);
  if(mode==='new')return list.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
  if(activeRootCategory)return arrangeCategoryListings(list);
  const store=list.filter(p=>p.is_store||p.seller==='KLB STORE');
  const sellers=list.filter(p=>!(p.is_store||p.seller==='KLB STORE')).sort(organicListingCompare);
  return [...store.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))),...sellers];
}
function render(){
  const f=favorites();
  let list=products.filter(p=>(!activeRootCategory||String(p.catalog_category||'other')===activeRootCategory)&&(activeSubcategory==='all'||String(p.catalog_subcategory||'other')===activeSubcategory)&&(`${p.title} ${p.desc} ${p.seller||''}`.toLowerCase().includes(search.value.toLowerCase())));
  {const mn=Number(($('#fMin')||{}).value),mx=Number(($('#fMax')||{}).value),st=$('#fStock')?$('#fStock').checked:false,au=$('#fAuto')?$('#fAuto').checked:false;const autoSet=window.KLBAutoIds||null;
   list=list.filter(p=>(!(mn>0)||Number(p.price)>=mn)&&(!(mx>0)||Number(p.price)<=mx)&&(!st||Number(p.stock??1)>0)&&(!au||(autoSet&&autoSet.has(String(p.id)))))}
  list=sortCatalog(list);
  grid.innerHTML=list.map(p=>{
    const rating=Number(p.seller_rating||0),reviews=Number(p.seller_review_count||0),promoted=Number(p.promotion_rank)>0;
    const badge=promoted?'<span class="product-promotion-badge">ТОП КАТЕГОРИИ</span>':(p.is_store||p.seller==='KLB STORE'?'<span class="product-store-badge">KLB STORE</span>':'<span class="product-label">KLB</span>');
    return `<article class="product-card" data-seller="${esc(p.seller_id||'')}"><div class="product-image">${badge}${window.KLBAutoIds&&window.KLBAutoIds.has(String(p.id))?'<span class="instant-badge">Мгновенно ⚡</span>':''}${p.image?`<img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:12px">`:`<span class="placeholder-symbol">${esc(p.symbol||'✦')}</span>`}</div><div class="product-info"><div class="product-card-category">${esc(categoryForSlug(p.catalog_category).name)} · ${esc(catalogSubcategoryName(p.catalog_category,p.catalog_subcategory))}</div><h3>${esc(p.title)}</h3><p>${esc(p.desc||p.description||'Цифровой товар')}</p>${p.seller?`<small class="product-seller">${p.seller==='KLB STORE'?'Магазин KLB STORE':`Продавец: ${esc(p.seller)}`}</small>`:''}<div class="product-rating-line">${reviews?`<span>★ ${rating.toFixed(2)}</span><small>${reviews} отзывов продавца</small>`:'<small>Пока без отзывов</small>'}</div><div class="product-bottom"><span class="price">${Number(p.price||0).toLocaleString('ru-RU')} ₽</span><button class="buy-button" data-product="${esc(p.id)}">Купить</button><button class="heart-button ${f.has(String(p.id))?'is-favorite':''}" data-fav="${esc(p.id)}" aria-label="В избранное">${f.has(String(p.id))?'♥':'♡'}</button></div></div></article>`;
  }).join('');
  empty.hidden=list.length>0;empty.textContent=activeRootCategory?'В этой подкатегории пока нет одобренных объявлений.':'Пока нет одобренных объявлений. Загляни позже.';favCount.textContent=f.size;
  const count=$('#catalogResultCount');if(count)count.textContent=`Найдено товаров: ${list.length}`;
}
renderRootCategories();
document.getElementById('rootCategoryList').addEventListener('click',e=>{
  const btn=e.target.closest('[data-root-category]');if(!btn)return;
  activeRootCategory=btn.dataset.rootCategory==='all'?null:btn.dataset.rootCategory;activeSubcategory='all';
  document.querySelectorAll('#rootCategoryList [data-root-category]').forEach(b=>b.classList.toggle('active',b===btn));
  setCatalogContext();render();
  document.getElementById('catalog').scrollIntoView({behavior:'smooth',block:'start'});
});
loadCategories();
$('#categoryBack').onclick=()=>{activeRootCategory=null;activeSubcategory='all';document.querySelectorAll('#rootCategoryList [data-root-category]').forEach(b=>b.classList.toggle('active',b.dataset.rootCategory==='all'));setCatalogContext();render();document.getElementById('categories').scrollIntoView({behavior:'smooth',block:'start'})};
$('#subcategoryTabs').addEventListener('click',e=>{const btn=e.target.closest('[data-subcategory]');if(!btn)return;activeSubcategory=btn.dataset.subcategory;setCatalogContext();render()});
search.addEventListener('input',render);sort.addEventListener('change',render);
document.querySelectorAll('#fMin,#fMax,#fStock,#fAuto').forEach(i=>i.addEventListener('input',render));
if($('#fReset'))$('#fReset').onclick=()=>{['#fMin','#fMax'].forEach(q=>$(q).value='');$('#fStock').checked=true;$('#fAuto').checked=false;render()};
if($('#sortTabs'))$('#sortTabs').addEventListener('click',e=>{const b=e.target.closest('[data-sort]');if(!b)return;sort.value=b.dataset.sort;document.querySelectorAll('#sortTabs [data-sort]').forEach(x=>x.classList.toggle('on',x===b));render()});
grid.addEventListener('click', async e => {
  const fav=e.target.closest('[data-fav]');
  if(fav){if(!current){authDialog('signup');notify('Создай аккаунт или войди, чтобы добавлять товары в избранное.');return;}const id=String(fav.dataset.fav),set=favorites();fav.disabled=true;try{if(SB){const added=await SB.toggleFavoriteListing(id);added?set.add(id):set.delete(id)}else{set.has(id)?set.delete(id):set.add(id);setFavs(set)}if(SB)remoteFavoriteIds=new Set(set);render()}catch(error){notify(SB?SB.ruError(error):'Не удалось изменить избранное');fav.disabled=false}return;}
  const buy=e.target.closest('[data-product]');if(!buy)return;const product=products.find(p=>String(p.id)===buy.dataset.product);if(!product)return;
  if(SB){if(!current){authDialog('login');notify('Войди в аккаунт, чтобы купить товар');return;}checkoutDialog(product);return;}
  ensureLogin(()=>{const orders=read(ORDERS,[]);orders.push({id:'KL-'+Date.now().toString().slice(-6),buyer:current.username,buyerId:current.id,product:product.title,productId:product.id,seller:product.seller||'KLB STORE',price:product.price,status:'Новый',created:new Date().toLocaleString('ru-RU')});write(ORDERS,orders);modal('Демо-заказ создан',`<div class="order-success"><span>✓</span><h3>Заказ сохранён в демо-режиме</h3><p>${esc(product.title)}</p><b>${Number(product.price).toLocaleString('ru-RU')} ₽</b><p class="modal-lead">Для реальной оплаты, чатов и удержания средств подключи Supabase и выполни миграцию маркетплейса.</p></div>`)});
});
$('#favoritesBtn').onclick=()=>{if(!current){authDialog('signup');return}showFavorites()};$('#loginBtn').onclick=()=>current?profileMenu():authDialog('login');if($('#chatsBtn'))$('#chatsBtn').onclick=()=>openChats();$('#sellerBtn').onclick=sellerApply;refreshHeader();setCatalogContext();render();
async function loadCatalog(){try{if(!SB)return;products=(await SB.catalog()).map(p=>({id:p.id,seller_id:p.seller_id,title:p.title,description:p.description,desc:p.description||'Цифровой товар',price:Number(p.price)||0,category:p.category||'other',catalog_category:p.catalog_category||'other',catalog_subcategory:p.catalog_subcategory||'other',stock:Number(p.stock||0),created_at:p.created_at,image:p.image_url||'',symbol:'✦',label:'KLB',seller:p.seller||'',is_store:p.seller_role==='admin',seller_rating:Number(p.seller_rating||0),seller_review_count:Number(p.seller_review_count||0),promotion_rank:Number(p.promotion_rank||0),promoted_at:p.promoted_at||null}));render()}catch(e){console.error(e);notify(SB.ruError(e)||'Не удалось загрузить каталог')}}
const telegramCallbackParams=new URLSearchParams(location.search);
if(telegramCallbackParams.has('code')||telegramCallbackParams.has('error')){
  handleTelegramOidcCallback().catch(error=>{console.error('KLB Telegram OIDC callback:',error);notify(SB?.ruError?SB.ruError(error):String(error.message||error));refreshProfile().then(refreshHeader);});
}else if(window.Telegram?.WebApp?.initData){
  handleTelegramMiniAppStartup().catch(async error=>{
    console.error('KLB Telegram Mini App auth:',error);
    try{await refreshProfile();await loadCatalog();}catch{}
    modal('Не удалось войти через Telegram',`<p class="form-error">${esc(SB?.ruError?SB.ruError(error):String(error.message||error))}</p><p class="modal-lead">Проверь публикацию функции telegram-auth и секрет TELEGRAM_BOT_TOKEN в Supabase.</p><button class="primary-action" id="telegramMiniAppRetry">Повторить вход</button>`);
    $('#telegramMiniAppRetry').onclick=()=>handleTelegramMiniAppStartup(true).catch(e=>notify(SB?.ruError?SB.ruError(e):String(e.message||e)));
  });
}else if(SB)refreshProfile().then(()=>{refreshHeader();return loadCatalog()}).then(()=>{if(sessionStorage.getItem(PENDING_CHAT))openPendingChatIfReady()});

/* ---- Присутствие и непрочитанные сообщения ---- */
(function(){
  if(!SB)return;
  let seenUnread=null,tick=0,busy=false;
  const setBadge=n=>{document.querySelectorAll('#chatsBtn,.tabbar [data-tab="chat"]').forEach(b=>{if(n>0)b.setAttribute('data-unread',n>99?'99+':String(n));else b.removeAttribute('data-unread')})};
  async function poll(){
    if(!current||busy||document.hidden)return;busy=true;
    try{
      if(tick++%3===0)SB.heartbeat();
      const rows=await SB.unreadChats();
      const total=rows.reduce((n,r)=>n+Number(r.unread||0),0);
      const openId=$('#chatMessages')?document.querySelector('#chatSendForm')?.dataset.chat:null;
      setBadge(total);
      if(seenUnread!==null){
        const fresh=rows.filter(r=>Number(r.unread)>(seenUnread[r.chat_id]||0)&&r.chat_id!==openId);
        if(fresh.length){const r=fresh[0],txt=String(r.last_body||'').replace(/\s+/g,' ').slice(0,80);notify(`💬 ${r.from_username}: ${txt}`)}
      }
      seenUnread=Object.fromEntries(rows.map(r=>[r.chat_id,Number(r.unread)]));
    }catch(e){console.warn('KLB unread poll:',e)}finally{busy=false}
  }
  window.KLBUnreadPoll=()=>{seenUnread=null;poll()};
  setInterval(poll,20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
  setTimeout(poll,2500);
})();
})();
