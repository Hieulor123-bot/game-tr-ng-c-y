import { Game } from './core/Game.js';
import { hydrateIcons } from './ui/IconSet.js';

window.addEventListener('DOMContentLoaded', () => {
  hydrateIcons();
  try {
    const game = new Game('gameCanvas');
    window.game = game;
    window.__bloomBootReady = true;
    if (window.__bloomBootTimer) window.clearTimeout(window.__bloomBootTimer);
  } catch (error) {
    console.error('BOOT_FAILED:', error);
    const loadingText = document.getElementById('loadingText');
    if (loadingText) loadingText.textContent = 'Game gặp lỗi khi khởi động. Hãy bấm Ctrl + F5 và kiểm tra console.';
  }
});

// Telegram may change safe areas after expansion or orientation changes.
const tg=window.Telegram?.WebApp;
if(tg){
 const resize=()=>{
  for(const side of ['top','bottom','left','right']){
   const v=(Number(tg.safeAreaInset?.[side])||0)+(Number(tg.contentSafeAreaInset?.[side])||0);
   document.documentElement.style.setProperty('--tg'+side[0].toUpperCase(),Math.max(0,v)+'px');
  }
 };
 resize();
 for(const event of ['safeAreaChanged','contentSafeAreaChanged','viewportChanged'])tg.onEvent?.(event,resize);
}
