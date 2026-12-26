const DEFAULT = {
    color: '#7fa36b',
    accent: '#f3e7c9',
    shortName: 'HẠT',
    emoji: '🌱'
};

const VISUALS = {
    grass: { color: '#78a85a', accent: '#dcecc9', shortName: 'CỎ', emoji: '🌿' },
    carrot: { color: '#e88945', accent: '#fff0d7', shortName: 'CÀ RỐT', emoji: '🥕' },
    wheat: { color: '#d4a843', accent: '#fff4bf', shortName: 'LÚA MÌ', emoji: '🌾' },
    cabbage: { color: '#7fa36b', accent: '#f3e7c9', shortName: 'BẮP CẢI', emoji: '🥬' },
    corn: { color: '#d7ab3d', accent: '#fff4bf', shortName: 'NGÔ', emoji: '🌽' },
    tomato: { color: '#e63946', accent: '#ffe3e3', shortName: 'CÀ CHUA', emoji: '🍅' },
    watermelon: { color: '#2a9d8f', accent: '#e9f5f3', shortName: 'DƯA HẤU', emoji: '🍉' },
    pineapple: { color: '#e9c46a', accent: '#fefae0', shortName: 'DỨA', emoji: '🍍' },
    grape: { color: '#8066a8', accent: '#eee6ff', shortName: 'NHO', emoji: '🍇' },
    sunflower: { color: '#d7ab3d', accent: '#fff4bf', shortName: 'H.DƯƠNG', emoji: '🌻' },
    strawberry: { color: '#c85b62', accent: '#ffe0df', shortName: 'DÂU', emoji: '🍓' },
    mushroom: { color: '#ad725e', accent: '#f5e7df', shortName: 'NẤM', emoji: '🍄' },
    pumpkin: { color: '#d98236', accent: '#ffead5', shortName: 'BÍ', emoji: '🎃' },
    crystal: { color: '#69a9b8', accent: '#ddf7ff', shortName: 'PHA LÊ', emoji: '💎' },
    gold_tree: { color: '#b4933f', accent: '#fff2bf', shortName: 'CÂY VÀNG', emoji: '🌳' },
    star_tree: { color: '#bea34e', accent: '#fff7cf', shortName: 'CÂY SAO', emoji: '⭐' },
    dragon_tree: { color: '#a85d59', accent: '#ffe3df', shortName: 'CÂY RỒNG', emoji: '🐉' },
    galaxy: { color: '#59638f', accent: '#e8e9ff', shortName: 'THIÊN HÀ', emoji: '🌌' }
};

export function getCropVisual(cropId) {
    return { ...DEFAULT, ...(VISUALS[String(cropId || '').toLowerCase()] || {}) };
}
