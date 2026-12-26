import {crops} from '../data/cropAtlas.js';
export function portrait(id){
 const i=crops.indexOf(id);
 return i<0?getIconMarkup('seed'):'<span aria-hidden="true" class="cropPortrait" style="background-position:'+i*100/7+'% 100%"></span>';
}
const paths = {
 decor:'<path d="M3 18c3-8 6 2 9-6l-2-2c-6 0-3 6-7 8Zm8-9L19 2q4-1 2 3l-8 7M5 21h14"/>',
    seed: '<path d="M12 21c0-7 2.8-12.2 8-16-1 7.5-4.2 12.2-8 16Z"/><path d="M12 21c0-5.8-2.4-10-7-13 0 5.8 2.2 10.2 7 13Z"/><path d="M12 21V10"/>',
    journal: '<rect x="5" y="3" width="15" height="18" rx="3"/><path d="M9 3v18M3 8h4M3 16h4M12 14c0-4 1-6 5-6 0 4-1 6-5 6zm0 0v2"/>',
    garden: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/><path d="M9.5 20v-6h5v6"/><path d="M15.5 8.5c1.7-1.2 3.2-1.2 4.5-.2"/>',
    sell: '<path d="M5 8h14l-1.2 11H6.2L5 8Z"/><path d="M8 8c0-2.2 1.8-4 4-4s4 1.8 4 4"/><path d="M9 12h6"/><path d="m12 10 2 2-2 2"/>',
    bag: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M9 13h6"/>',
    tasks: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 4.5h6"/><path d="m8 10 1.5 1.5L12 9"/><path d="M13 11h3"/><path d="m8 15 1.5 1.5L12 14"/><path d="M13 16h3"/>',
    history: '<path d="M7 3h10v18l-2-1.5L12 21l-3-1.5L7 21V3Z"/><path d="M10 8h4"/><path d="M10 12h5"/><path d="M10 16h3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    gear: '<path d="M4 8h16v11H4V8Z"/><path d="M8 8V5h8v3"/><path d="M4 12h16"/><path d="M10 12v2h4v-2"/>',
    watering: '<path d="M5 8h9v11H6.5A2.5 2.5 0 0 1 4 16.5V9a1 1 0 0 1 1-1Z"/><path d="M14 10h3.5L21 7"/><path d="M14 13h4"/><path d="M8 5h3"/>',
    fertilizer: '<path d="M8 3h8v4H8V3Z"/><path d="M6 7h12l1 14H5L6 7Z"/><path d="M9 13c1.8-2.2 4.2-2.2 6 0-1.8 2.3-4.2 2.3-6 0Z"/>',
    sprinkler: '<path d="M12 5v14"/><path d="M7 19h10"/><path d="M8 8h8"/><path d="M8 8c-2.7 0-4.5 1-5.5 3"/><path d="M16 8c2.7 0 4.5 1 5.5 3"/><path d="M5 12v.01M19 12v.01M3 14v.01M21 14v.01"/>',
    lens: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/><path d="M10.5 7v7M7 10.5h7"/>',
    glove: '<path d="M7 12V6a1.5 1.5 0 0 1 3 0v4"/><path d="M10 10V4.5a1.5 1.5 0 0 1 3 0V10"/><path d="M13 10V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M16 11V8a1.5 1.5 0 0 1 3 0v6c0 4-2.5 7-6.5 7H11c-3 0-5-1.5-6-4l-1-3a1.8 1.8 0 0 1 3.3-1.4L9 15"/>',
    shop: '<path d="M4 9h16l-1-5H5L4 9Z"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/><path d="M4 9c0 1.5 1 2.5 2.3 2.5S8.7 10.5 8.7 9c0 1.5 1 2.5 2.3 2.5s2.3-1 2.3-2.5c0 1.5 1 2.5 2.3 2.5S18 10.5 18 9"/>',
    wallet: '<path d="M4 7.5h14a2 2 0 0 1 2 2V19H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12"/><path d="M15 11h5v5h-5a2.5 2.5 0 0 1 0-5Z"/><circle cx="15.5" cy="13.5" r=".6"/>',
    vip: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
    leaf: '<path d="M20 4C12 4 6 7.5 6 13c0 3.8 3 6 6.5 6C18 19 20 12 20 4Z"/><path d="M4 21c2.8-5.6 7-9 13-12"/>',
    gem: '<path d="m7 4-4 6 9 10 9-10-4-6H7Z"/><path d="m3 10 9 10 9-10"/><path d="M7 4 5 10l7 10 7-10-2-6"/><path d="M5 10h14"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9h.01M18 15h.01"/>',
    energy: '<path d="m13 2-7 11h6l-1 9 7-12h-6l1-8Z"/>',
    level: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9L12 3Z"/>',
    shovel: '<path d="m15.5 3.5 5 5-2.4 2.4-5-5 2.4-2.4Z"/><path d="m14.3 7.1-7.8 7.8"/><path d="M6.5 14.9c-2 2-2.4 4.2-1.2 5.4 1.2 1.2 3.4.8 5.4-1.2l2.2-2.2-4.2-4.2-2.2 2.2Z"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>'
};

export function getIconMarkup(name, className = 'uiIcon') {
    const path = paths[name] || paths.leaf;
    return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

export function hydrateIcons(root = document) {
    root.querySelectorAll('[data-ui-icon]').forEach((element) => {
        const name = element.dataset.uiIcon;
        element.innerHTML = getIconMarkup(name);
    });
}
