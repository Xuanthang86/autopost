import {
  state,
  loadStateFromStorage,
  loadAllMedia,
  computeStats,
  subscribe,
  emit,
} from './state.js';
import { fetchAiStatus } from './services/aiClient.js';
import { resumePendingBackgroundJobs } from './services/publishRunner.js';
import { el, fmtDateTimeVN, icon } from './utils.js';
import { mountOverlayHosts } from './components/ui.js';
import { renderOverview } from './views/overview.js';
import { renderAccounts } from './views/accounts.js';
import { renderComposer } from './views/composer.js';
import { renderAiStudio } from './views/aiStudio.js';
import { renderMediaLibrary } from './views/mediaLibrary.js';
import { renderCalendar } from './views/calendar.js';
import { renderPostsManager } from './views/postsManager.js';
import { renderActivityLog } from './views/activityLog.js';
import { renderSettings } from './views/settings.js';
import { renderGuide } from './views/guide.js';
import { renderFlowers } from './views/flowers.js';

const NAV_GROUPS = [
  {
    label: 'Điều hành',
    items: [
      { id: 'overview', label: 'Trang chủ', icon: 'home' },
      { id: 'connect', label: 'Kết nối tài khoản', icon: 'link' },
      { id: 'pages', label: 'Quản lý Fanpage', icon: 'pages', countKey: 'pagesConnected' },
    ],
  },
  {
    label: 'Nội dung',
    items: [
      { id: 'composer', label: 'Soạn thảo bài viết', icon: 'edit', countKey: 'composerActive' },
      { id: 'flowers', label: 'Danh mục hoa', icon: 'flower' },
      { id: 'ai', label: 'Biên tập bằng AI', icon: 'spark' },
      { id: 'media', label: 'Thư viện hình ảnh', icon: 'image', countKey: 'mediaCount' },
    ],
  },
  {
    label: 'Xuất bản',
    items: [
      { id: 'calendar', label: 'Lịch đăng bài', icon: 'calendar' },
      { id: 'published', label: 'Lịch sử đăng bài', icon: 'check', countKey: 'historyTotal' },
      { id: 'drafts', label: 'Bản nháp', icon: 'file', countKey: 'drafts' },
    ],
  },
  {
    label: 'Hệ thống',
    items: [
      { id: 'activity', label: 'Lịch sử hoạt động', icon: 'clock' },
      { id: 'settings', label: 'Cài đặt', icon: 'settings' },
      { id: 'guide', label: 'Hướng dẫn sử dụng', icon: 'book' },
    ],
  },
];

const ROUTE_TITLES = {
  overview: 'Trang chủ',
  connect: 'Kết nối tài khoản',
  pages: 'Quản lý Fanpage',
  composer: 'Soạn thảo bài viết',
  flowers: 'Đăng bài theo danh mục hoa',
  ai: 'Biên tập bằng AI',
  media: 'Thư viện hình ảnh',
  calendar: 'Lịch đăng bài',
  published: 'Lịch sử đăng bài',
  drafts: 'Bản nháp',
  activity: 'Lịch sử hoạt động',
  settings: 'Cài đặt',
  guide: 'Hướng dẫn sử dụng',
};

let sidebarOpen = false;
let notifOpen = false;

const appRoot = document.getElementById('app');

function closeSidebar() {
  sidebarOpen = false;
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('open');
}

function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  document.getElementById('sidebar')?.classList.toggle('open', sidebarOpen);
  document.getElementById('sidebar-backdrop')?.classList.toggle('open', sidebarOpen);
}

function getRoutePath(route) {
  return route === 'overview' ? '/' : `/${route}`;
}

function resolveRouteFromLocation() {
  const hashRoute = window.location.hash.replace(/^#\/?/, '').trim();
  if (hashRoute && ROUTE_TITLES[hashRoute]) {
    return { route: hashRoute, hadHash: true };
  }
  const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
  if (!cleanPath) return { route: 'overview', hadHash: Boolean(window.location.hash) };
  if (ROUTE_TITLES[cleanPath]) return { route: cleanPath, hadHash: Boolean(window.location.hash) };
  return { route: 'overview', hadHash: Boolean(window.location.hash) };
}

export function navigate(route, { replace = false } = {}) {
  const valid = ROUTE_TITLES[route] ? route : 'overview';
  state.route = valid;
  if (valid === 'drafts') state.manager.tab = 'draft';
  if (valid === 'published') state.manager.tab = 'published';
  closeSidebar();
  notifOpen = false;
  const nextPath = getRoutePath(valid);
  if (window.location.pathname !== nextPath || window.location.hash) {
    const fn = replace ? window.history.replaceState : window.history.pushState;
    fn.call(window.history, { route: valid }, '', nextPath);
  }
  renderApp();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderActiveView() {
  switch (state.route) {
    case 'connect':
      return renderAccounts({ mode: 'connect', navigate });
    case 'pages':
      return renderAccounts({ mode: 'pages', navigate });
    case 'composer':
      return renderComposer({ navigate });
    case 'flowers':
      return renderFlowers({ navigate });
    case 'ai':
      return renderAiStudio({ navigate });
    case 'media':
      return renderMediaLibrary({ navigate });
    case 'calendar':
      return renderCalendar({ navigate });
    case 'published':
      return renderPostsManager({ defaultTab: 'published', navigate });
    case 'drafts':
      return renderPostsManager({ defaultTab: 'draft', navigate });
    case 'activity':
      return renderActivityLog();
    case 'settings':
      return renderSettings({ navigate });
    case 'guide':
      return renderGuide({ navigate });
    case 'overview':
    default:
      return renderOverview({ navigate });
  }
}

function renderShell() {
  const stats = computeStats();
  const unseen = Math.max(0, state.activity.length - state.notificationsSeenCount);

  const sidebar = el('aside', { id: 'sidebar', className: `sidebar${sidebarOpen ? ' open' : ''}`, 'aria-label': 'Điều hướng chính' }, [
    el('div', { className: 'sidebar-brand' }, [
      el('span', { className: 'brand-link', text: 'Danh mục' }),
      el('button', {
        type: 'button',
        className: 'sidebar-close-btn',
        'aria-label': 'Đóng menu',
        text: '×',
        onClick: closeSidebar,
      }),
    ]),
    el(
      'nav',
      { className: 'sidebar-nav' },
      NAV_GROUPS.flatMap((grp) => [
        el('div', { className: 'nav-group-label', text: grp.label }),
        ...grp.items.map((item) => {
          const count = item.countKey ? stats[item.countKey] : 0;
          return el('button', {
            type: 'button',
            className: `nav-item${state.route === item.id ? ' active' : ''}`,
            'aria-current': state.route === item.id ? 'page' : undefined,
            onClick: () => navigate(item.id),
          }, [
            icon(item.icon, 16),
            el('span', { text: item.label }),
            count > 0 ? el('span', { className: 'nav-count', text: String(count) }) : null,
          ]);
        }),
      ])
    ),
    el('div', { className: 'sidebar-footer' }, [
      el('span', { text: 'Autopost Workspace' }),
      el('a', { href: '/privacy.html', target: '_blank', rel: 'noopener noreferrer', text: 'Chính sách quyền riêng tư' }),
    ]),
  ]);

  const backdrop = el('div', {
    id: 'sidebar-backdrop',
    className: `sidebar-backdrop${sidebarOpen ? ' open' : ''}`,
    onClick: closeSidebar,
  });

  const notifWrap = el('div', { className: 'notif-wrap' }, [
    el('button', {
      type: 'button',
      className: 'topbar-icon-btn',
      'aria-label': 'Thông báo hoạt động',
      'aria-haspopup': 'true',
      'aria-expanded': notifOpen ? 'true' : 'false',
      onClick: (e) => {
        e.stopPropagation();
        notifOpen = !notifOpen;
        if (notifOpen) state.notificationsSeenCount = state.activity.length;
        renderApp();
      },
    }, [
      icon('bell', 16),
      unseen > 0 ? el('span', { className: 'notif-count', text: unseen > 9 ? '9+' : String(unseen) }) : null,
    ]),
    notifOpen
      ? el('div', { className: 'notif-panel', role: 'dialog', 'aria-label': 'Thông báo gần đây', onClick: (e) => e.stopPropagation() }, [
          el('div', { className: 'notif-head' }, [
            el('span', { text: 'Thông báo gần đây' }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Xem tất cả',
              onClick: () => navigate('activity'),
            }),
          ]),
          el(
            'div',
            { className: 'notif-body' },
            state.activity.length
              ? state.activity.slice(0, 6).map((item) =>
                  el('div', { className: 'notif-row' }, [
                    el('div', { text: item.title, style: 'font-weight:500;' }),
                    item.detail ? el('div', { text: item.detail, style: 'font-size:12px;color:var(--ink-secondary);' }) : null,
                    el('div', { className: 'notif-row-meta', text: fmtDateTimeVN(item.at) }),
                  ])
                )
              : el('div', { className: 'notif-row', text: 'Chưa có thông báo mới.', style: 'color:var(--ink-muted);' })
          ),
        ])
      : null,
  ]);

  const topbar = el('header', { className: 'topbar' }, [
    el('div', { className: 'topbar-left' }, [
      el('button', {
        type: 'button',
        className: 'menu-toggle',
        'aria-label': 'Mở menu điều hướng',
        onClick: toggleSidebar,
      }, icon('menu', 18)),
      el('a', {
        href: '/',
        className: 'topbar-brand',
        onClick: (e) => {
          e.preventDefault();
          navigate('overview');
        },
      }, [
        el('img', { src: '/public/logo-mark.png', alt: 'Logo Autopost' }),
        el('span', { text: 'Autopost' }),
      ]),
    ]),
    el('div', { className: 'topbar-right' }, [
      el('span', {
        className: 'conn-summary',
        text: stats.pagesConnected
          ? `${stats.pagesSelected}/${stats.pagesConnected} Fanpage đã chọn`
          : 'Chưa kết nối Fanpage',
      }),
      notifWrap,
      el('button', {
        type: 'button',
        className: 'topbar-icon-btn',
        'aria-label': 'Hướng dẫn sử dụng',
        onClick: () => navigate('guide'),
      }, icon('help', 16)),
      el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm btn-hide-mobile',
        onClick: () => navigate('composer'),
      }, [icon('plus', 14), 'Soạn bài']),
    ]),
  ]);

  const viewport = el('main', { className: 'viewport', id: 'viewport' }, renderActiveView());

  const footer = el('footer', { className: 'app-footer' }, [
    el('div', { className: 'app-footer-copy', text: 'Copyright © 2026 by Autopost' }),
    el('div', { className: 'app-footer-desc', text: 'Công cụ lên lịch đăng bài Facebook & biên tập nội dung bằng AI' }),
  ]);

  const mainCol = el('div', { className: 'app-main' }, [topbar, viewport, footer]);
  return el('div', { className: 'app-shell' }, [sidebar, backdrop, mainCol]);
}

function preserveFocusAndRender() {
  const active = document.activeElement;
  const activeId = active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA' || active?.tagName === 'SELECT'
    ? active.getAttribute('placeholder') || active.getAttribute('aria-label')
    : null;
  const selStart = active && 'selectionStart' in active ? active.selectionStart : null;
  const selEnd = active && 'selectionEnd' in active ? active.selectionEnd : null;

  renderApp();

  if (activeId) {
    const escaped = CSS?.escape ? CSS.escape(activeId) : activeId.replace(/"/g, '\\"');
    const restored =
      appRoot.querySelector(`[aria-label="${escaped}"]`) ||
      appRoot.querySelector(`[placeholder="${escaped}"]`);
    if (restored) {
      restored.focus();
      if (selStart !== null && typeof restored.setSelectionRange === 'function') {
        try {
          restored.setSelectionRange(selStart, selEnd ?? selStart);
        } catch {}
      }
    }
  }
}

function renderApp() {
  if (!appRoot) return;
  appRoot.textContent = '';
  appRoot.appendChild(renderShell());
}

function bootstrap() {
  mountOverlayHosts();
  loadStateFromStorage();

  const initial = resolveRouteFromLocation();
  state.route = initial.route;
  if (initial.route === 'drafts') state.manager.tab = 'draft';
  if (initial.route === 'published') state.manager.tab = 'published';
  if (initial.hadHash) {
    window.history.replaceState({ route: initial.route }, '', getRoutePath(initial.route));
  }

  document.addEventListener('click', () => {
    if (notifOpen) {
      notifOpen = false;
      renderApp();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (notifOpen) {
        notifOpen = false;
        renderApp();
      }
      if (sidebarOpen) {
        closeSidebar();
      }
    }
  });

  window.addEventListener('popstate', () => {
    const resolved = resolveRouteFromLocation();
    if (resolved.hadHash) {
      window.history.replaceState({ route: resolved.route }, '', getRoutePath(resolved.route));
    }
    if (resolved.route !== state.route) {
      state.route = resolved.route;
      if (resolved.route === 'drafts') state.manager.tab = 'draft';
      if (resolved.route === 'published') state.manager.tab = 'published';
      renderApp();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = window.location.hash.replace(/^#\/?/, '').trim();
    if (next && ROUTE_TITLES[next]) {
      window.history.replaceState({ route: next }, '', getRoutePath(next));
      if (next !== state.route) {
        state.route = next;
        if (next === 'drafts') state.manager.tab = 'draft';
        if (next === 'published') state.manager.tab = 'published';
        renderApp();
      }
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.dirty || state.busySend) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  subscribe((reason) => {
    if (reason === 'posts' || reason === 'calendar' || reason === 'manager' || reason === 'media' || reason === 'activity' || reason === 'flower') {
      preserveFocusAndRender();
    } else {
      renderApp();
    }
  });

  renderApp();

  // Load IndexedDB images, resume background publish jobs & fetch server AI status asynchronously
  loadAllMedia().catch(() => {});
  resumePendingBackgroundJobs().catch(() => {});
  fetchAiStatus()
    .then((data) => {
      state.aiStatus = data?.providers || { gemini: false, openai: false, claude: false };
      state.aiModels = data?.models || null;
      emit('status');
    })
    .catch(() => {
      state.aiStatus = { gemini: false, openai: false, claude: false };
      emit('status');
    });
}

bootstrap();
