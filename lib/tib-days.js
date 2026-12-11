// 藏曆 special days: monthly practice days, annual festivals and merit-multiplying months.
// Dates are Tibetan lunar dates (浦派 Phugpa calendar, computed by lib/tibetan-date.js).
// Sources: Shambhala "Special Practice Days in the Tibetan Calendar" (after Cornu, Lochen Dharmaśrī
// and Kunkyen Tenpe Nyima), FPMT practice calendars, and the monthly 佛菩薩節日 common in Chinese 藏曆.
(function () {
  // every month, by lunar day; tsok: a 薈供 day
  const MONTHLY = {
    8: [{ t: '藥師佛日・度母日', d: '初八，藥師佛節日，亦為度母日。宜修藥師佛、度母，祈求健康長壽。', link: ['yaoshi', 'lvdumu'] }],
    10: [{ t: '蓮師日', d: '初十，蓮花生大士節日。宜修蓮師七句祈請文、蓮師心咒與會供。', tsok: true, link: ['lianshi'] }],
    15: [{ t: '阿彌陀佛日・滿月', d: '十五，滿月，阿彌陀佛節日，亦為佛陀日。宜誦經、持咒、放生、受持八關齋戒。', link: ['amituo'] }],
    18: [{ t: '觀世音菩薩日', d: '十八，觀世音菩薩節日。宜持六字大明咒、修觀音法。', link: ['guanyin'] }],
    25: [{ t: '空行母日', d: '廿五，空行母節日，空行聚會之日。宜修空行法、會供。', tsok: true }],
    29: [{ t: '護法日', d: '廿九，護法節日。宜供護法、酬補、煨桑。', tsok: true, tsokName: '護法薈供（酬補）' }],
    30: [{ t: '釋迦牟尼佛日・新月', d: '三十，新月，釋迦牟尼佛節日。宜誦經、持咒、受持八關齋戒。' }],
  };
  // once a year, key 'month-day'; big: one of the 四大節日
  const ANNUAL = {
    '1-1': [{ t: '藏曆新年（洛薩）', d: '藏曆正月初一。傳統上初一至初三煨桑、供養、祈願。', link: ['weisang'] }],
    '1-15': [{ t: '神變節（四大節日之一）', d: '紀念佛陀於舍衛城十五日中示現神變，降伏六師外道。為神變期最後一天。', big: true }],
    '3-15': [{ t: '時輪金剛日', d: '紀念佛陀宣說《時輪金剛續》。' }],
    '4-7': [{ t: '佛陀誕辰', d: '依藏傳說法，釋迦牟尼佛於四月初七誕生於藍毗尼園。' }],
    '4-15': [{ t: '薩嘎達瓦節（四大節日之一）', d: '紀念佛陀成道與涅槃，為一年中最殊勝的日子。宜持戒、持素、放生、供燈、持咒。', big: true }],
    '5-15': [{ t: '世界煨桑節（贍部洲煨桑節）', d: '藏曆五月十五，普遍煨桑供養諸佛、護法與地方神祇的日子。', link: ['weisang'] }],
    '6-4': [{ t: '轉法輪節（四大節日之一）', d: '紀念佛陀成道後，於鹿野苑為五比丘初轉四聖諦法輪。', big: true }],
    '6-10': [{ t: '蓮師誕辰', d: '紀念蓮花生大士於達納郭夏湖蓮花中化生。' }],
    '6-15': [{ t: '佛陀入胎日', d: '紀念釋迦牟尼佛從兜率天降入摩耶夫人胎中。' }],
    '9-22': [{ t: '天降節（四大節日之一）', d: '紀念佛陀於三十三天為母說法三個月後，返回人間。', big: true }],
    '10-25': [{ t: '甘丹五供節（燃燈節）', d: '宗喀巴大師圓寂紀念日，家家點燈供養。' }],
    '12-29': [{ t: '年終除障（古朵）', d: '藏曆年底，傳統上清掃屋舍、煨桑、修除障法，遣除一年的障礙，迎接新年。' }],
  };
  // whole months
  const MONTHS = {
    1: { t: '神變月', d: '藏曆正月。初一至十五為神變期，紀念佛陀示現神變；傳統上說此期間行善、持咒功德倍增，宜精進修持、供燈、放生。' },
    4: { t: '薩嘎達瓦月（氐宿月）', d: '藏曆四月，佛陀誕生、成道、涅槃之月，一年中最殊勝的月份。傳統上說此月行善功德倍增，宜持素、不殺生、放生、布施、持咒；惡業亦同樣增長，須謹慎。' },
    6: { t: '轉法輪月', d: '藏曆六月，佛陀初轉法輪之月（初四轉法輪節），亦有蓮師誕辰（初十）。此月行善功德殊勝。' },
    9: { t: '天降月', d: '藏曆九月，佛陀從三十三天降返人間之月（廿二天降節）。傳統上說此月行善功德倍增。' },
  };
  // Days of a regular month that carry observances: `dates` are the lunar day numbers that fall on
  // this civil day (normally one; two when the next lunar day is omitted from the calendar).
  function observances(month, isLeapMonth, dates) {
    const out = [];
    for (const d of dates) {
      for (const o of MONTHLY[d] || []) out.push({ ...o, day: d });
      if (!isLeapMonth) for (const o of ANNUAL[month + '-' + d] || []) out.push({ ...o, day: d, annual: true });
    }
    return out;
  }
  window.TIBDAYS = { MONTHLY, ANNUAL, MONTHS, observances };
})();
