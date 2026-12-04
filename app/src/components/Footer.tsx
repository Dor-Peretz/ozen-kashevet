import { Logo } from './Logo';
import { OFFLINE, exportedAt } from '../offline';

/** Quiet footer: what the app is, the privacy promise, and the one caveat that matters. */
export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-brand">
        <Logo size={20} />
        <span className="footer-name">אוזן קשבת</span>
        <span className="footer-version">גרסה 0.1</span>
      </div>
      <div className="footer-notes">
        <span className="footer-note">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          {OFFLINE
            ? `עותק לשיתוף מ־${new Date(exportedAt ?? '').toLocaleDateString('he-IL')}. מה שתסמנו נשמר רק בדפדפן הזה, במחשב הזה.`
            : 'ההקלטות נשארות על המחשב שלך. העיבוד כולו מקומי, בלי ענן.'}
        </span>
        <span className="footer-sep" aria-hidden="true">·</span>
        <span className="footer-note">התמלול אוטומטי וייתכנו בו טעויות. האזינו בעצמכם לפני כל מסקנה.</span>
      </div>
      <div className="footer-meta">© {new Date().getFullYear()} אוזן קשבת</div>
    </footer>
  );
}
