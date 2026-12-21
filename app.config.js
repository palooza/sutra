// Everything that makes this app this app: names, texts, tabs, groups, servers. The code itself is shared (engine.txt).
// The part after "self.APP =" is strict JSON (no comments, no trailing commas). After changing it run
//   python3 tools/build_app.py
// Fields are explained in TEMPLATE.md.
self.APP = {
  "id": "paw",
  "store": "paw:",
  "cache": "",
  "name": "蘭老師持誦",
  "nameEn": "Lan Laoshi Chanting",
  "tagline": "咒語與儀軌練習",
  "description": "蘭老師的咒語與儀軌練習：祈請文、持咒次數、逐字字幕。",
  "about": "蘭老師的咒語與儀軌練習：聽錄音跟著念，字幕逐字上色；只有文字的儀軌可以引導閱讀並計數。可以分享給別人（傳網址，用瀏覽器打開後「加入主畫面」）。",
  "home": "蘭老師的咒語與儀軌練習：聽錄音跟著念，字幕逐字上色；只有文字的儀軌可以引導閱讀並計數。也有藏曆、計數器與共修。可以離線使用，並可加入手機主畫面。",
  "homeEn": "A practice app for teacher Lan's recorded mantras and rituals: chant along with the recordings while the text lights up word by word, read text-only rituals with a guided pace and counter, check the Tibetan calendar, and practice together in real time. Works offline and can be added to the home screen.",
  "contact": {"label": "GitHub", "url": "https://github.com/palooza/sutra/issues"},
  "privacyUpdated": "2026-12-13",
  "googleVerification": "bntafLexEppBeGXgK1S8Ef1hgbHNpxx_wAUYUXsgRAw",
  "colors": {"bg": "#151a33", "glow": "#2b3468", "line": "#2e3560", "gold": "#e7a92f", "gold2": "#f6cf6b"},
  "tabs": ["fav", "all", "seq", "cal", "cnt"],
  "syncServer": "https://sutra-sync.lanchisong.workers.dev",
  "cloud": true,
  "cats": ["咒語・聖號", "修法"],
  "editorGroups": [
    {"name": "發心・懺悔", "ids": ["siwuliang", "chaodu-kaishi", "chaodu-chanhui"]},
    {"name": "聖號", "ids": ["amituo", "yaoshi-shenghao", "dizang-shenghao"]},
    {"name": "心咒", "cat": "咒語・聖號", "ids": ["dari", "daguangming", "yaoshi", "jiefu-zhou", "guanyin", "liuzi-changdiao", "wenshu", "dizang", "jingang-saduo", "baisangai-xin", "lvdumu", "lianshi"]},
    {"name": "修法", "cat": "修法", "ids": ["dabai-sangai", "molizhi", "longwang", "longwang-shizi", "longwang-tancheng", "weisang", "lianshi-qiju", "yanmo-zan", "puxian", "dazuo"]},
    {"name": "其他", "ids": []},
    {"name": "迴向", "ids": ["dazuo-huixiang", "qianchu-huixiang", "chaodu-huixiang"]}
  ],
  "sitImages": ["shijia", "guanyin", "qianshou", "wenshu", "puxian", "dizang", "dashizhi", "mile", "xukongzang", "zhunti", "baidumu", "lvdumu", "amituo", "yaoshi", "lianshi", "jingang-saduo", "dari", "pilu", "baisangai", "molizhi", "boruo"]
};
