import { mountSidebar } from './sidebar.js';

mountSidebar();

const ORGANIZATION_EMAIL = 'helloparty@gmail.com';
const GMAIL_URL = 'https://mail.google.com/';
const NOTICE = 'Message previews are illustrative. View and reply to your real messages in Gmail.';

const messages = [
  {
    sender: 'Richmond community team',
    time: '9:20 am',
    subject: 'Friday food distribution',
    snippet: 'Can we confirm tomorrow’s operating hours?',
  },
  {
    sender: 'Volunteer coordinator',
    time: 'Yesterday',
    subject: 'A few extra hands this week',
    snippet: 'Our volunteers are ready to help your team.',
  },
  {
    sender: 'Housing support team',
    time: 'Tue',
    subject: 'Community resource update',
    snippet: 'Sharing this month’s housing support guide.',
  },
];

const externalIcon =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';

const styles = `
  .page-content:has(.inbox) { background: #f8f8f2; padding: 40px 32px; }
  .inbox { max-width: 1040px; }
  .inbox-topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    color: #667871; font-size: 12px;
  }
  .inbox-breadcrumb .current { color: #4b5f57; }
  .inbox h1 { margin: 26px 0 0; color: #1e4035; font-size: 34px; font-weight: 600; letter-spacing: -0.01em; }
  .inbox-tagline { margin: 6px 0 0; color: #6b7c75; font-size: 14px; }
  .inbox-email-card {
    display: flex; align-items: center; justify-content: space-between; gap: 20px;
    margin-top: 24px; padding: 24px 28px; border-radius: 12px;
    background: #03614e; color: #fff;
  }
  .inbox-email-label { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
  .inbox-email-address { margin: 8px 0 0; font-size: 22px; font-weight: 600; }
  .inbox-email-note { margin: 8px 0 0; font-size: 11px; opacity: 0.9; }
  .inbox-gmail-button {
    display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px;
    border-radius: 8px; background: #fff; color: #0b5b4a;
    font-size: 13px; font-weight: 700; text-decoration: none; white-space: nowrap;
  }
  .inbox-gmail-button:hover { background: #eef5f1; }
  .inbox-gmail-button svg, .inbox-reply-button svg {
    width: 13px; height: 13px; fill: none; stroke: currentColor;
    stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.2;
  }
  .inbox-columns {
    display: grid; grid-template-columns: minmax(260px, 9fr) minmax(320px, 16fr);
    align-items: start; gap: 18px; margin-top: 18px;
  }
  .inbox-panel { padding: 24px 18px; border-radius: 14px; background: #fff; }
  .inbox-panel-header { display: flex; align-items: center; justify-content: space-between; }
  .inbox-panel h2 { margin: 0; color: #1e4035; font-size: 20px; font-weight: 600; }
  .inbox-badge { color: #03614e; font-size: 9px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
  .inbox-list { display: grid; gap: 14px; margin-top: 20px; }
  .inbox-message {
    display: grid; gap: 7px; width: 100%; padding: 14px 14px 16px; border: 0;
    border-radius: 8px; background: #f8f8f2; color: #1e4035;
    font: inherit; text-align: left; cursor: pointer;
  }
  .inbox-message:hover { background: #eef1e8; }
  .inbox-message.selected { background: #e2ebe2; }
  .inbox-message:focus-visible { outline: 2px solid #03614e; outline-offset: 2px; }
  .inbox-message-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 11px; font-weight: 600; }
  .inbox-message-row time { color: #6b7c75; font-size: 10px; font-weight: 400; }
  .inbox-message-subject { font-size: 13px; font-weight: 700; }
  .inbox-message-snippet { color: #5f726a; font-size: 11px; }
  .inbox-preview { display: flex; min-height: 440px; flex-direction: column; padding: 28px 18px 18px; }
  .inbox-preview h2 { margin: 20px 0 0; font-size: 24px; }
  .inbox-preview-meta {
    display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
    margin-top: 24px; color: #1e4035; font-size: 12px; font-weight: 600;
  }
  .inbox-preview-meta time { color: #6b7c75; font-weight: 400; }
  .inbox-preview-body { margin: 28px 0 0; color: #1e4035; font-size: 15px; }
  .inbox-preview-notice { margin: 20px 0 0; color: #667871; font-size: 11px; }
  .inbox-reply-button {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    margin-top: auto; padding: 13px 16px; border-radius: 6px; background: #03614e;
    color: #fff; font-size: 12px; font-weight: 700; text-decoration: none;
  }
  .inbox-reply-button:hover { background: #02503f; }
  .inbox-footnote { margin: 24px 0 0; color: #667871; font-size: 11px; }
  @media (max-width: 900px) {
    .inbox-columns { grid-template-columns: 1fr; }
  }
  @media (max-width: 600px) {
    .page-content:has(.inbox) { padding: 24px 18px; }
    .inbox-email-card { flex-direction: column; align-items: flex-start; }
  }
`;

const style = document.createElement('style');
style.textContent = styles;
document.head.append(style);

const date = new Intl.DateTimeFormat('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
}).format(new Date());

const content = document.querySelector('#page-content');
if (content) {
  content.innerHTML = `
    <div class="inbox">
      <div class="inbox-topbar">
        <div class="inbox-breadcrumb">Partner workspace / <span class="current">Inbox</span></div>
        <time>${date}</time>
      </div>
      <h1>Inbox</h1>
      <p class="inbox-tagline">Keep every community connection close.</p>

      <section class="inbox-email-card" aria-label="Organization email">
        <div>
          <div class="inbox-email-label">Organization email</div>
          <p class="inbox-email-address">${ORGANIZATION_EMAIL}</p>
          <p class="inbox-email-note">Opens your email in a new tab.</p>
        </div>
        <a class="inbox-gmail-button" href="${GMAIL_URL}" target="_blank" rel="noopener noreferrer">
          Open Gmail inbox ${externalIcon}
        </a>
      </section>

      <div class="inbox-columns">
        <section class="inbox-panel" aria-labelledby="messages-heading">
          <div class="inbox-panel-header">
            <h2 id="messages-heading">Messages</h2>
            <span class="inbox-badge">Preview</span>
          </div>
          <div class="inbox-list" id="inbox-list"></div>
        </section>

        <section class="inbox-panel inbox-preview" aria-live="polite">
          <span class="inbox-badge">Message preview</span>
          <h2 id="preview-subject"></h2>
          <div class="inbox-preview-meta"><span id="preview-sender"></span><time id="preview-time"></time></div>
          <p class="inbox-preview-body" id="preview-body"></p>
          <p class="inbox-preview-notice">${NOTICE}</p>
          <a class="inbox-reply-button" href="${GMAIL_URL}" target="_blank" rel="noopener noreferrer">
            View &amp; reply in Gmail ${externalIcon}
          </a>
        </section>
      </div>
      <p class="inbox-footnote">${NOTICE}</p>
    </div>
  `;

  const list = content.querySelector('#inbox-list');
  const select = (index) => {
    const message = messages[index];
    content.querySelector('#preview-subject').textContent = message.subject;
    content.querySelector('#preview-sender').textContent = message.sender;
    content.querySelector('#preview-time').textContent = message.time;
    content.querySelector('#preview-body').textContent = message.snippet;
    list.querySelectorAll('.inbox-message').forEach((item, i) => {
      item.classList.toggle('selected', i === index);
      item.setAttribute('aria-pressed', String(i === index));
    });
  };

  messages.forEach((message, index) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'inbox-message';
    item.innerHTML = `
      <span class="inbox-message-row"><span></span><time></time></span>
      <span class="inbox-message-subject"></span>
      <span class="inbox-message-snippet"></span>
    `;
    item.querySelector('.inbox-message-row span').textContent = message.sender;
    item.querySelector('time').textContent = message.time;
    item.querySelector('.inbox-message-subject').textContent = message.subject;
    item.querySelector('.inbox-message-snippet').textContent = message.snippet;
    item.addEventListener('click', () => select(index));
    list.append(item);
  });

  select(0);
}