// 藏曆 special days: monthly practice days, annual festivals and merit-multiplying months.
// Dates are Tibetan lunar dates (浦派 Phugpa calendar, computed by lib/tibetan-date.js).
// Sources: Shambhala "Special Practice Days in the Tibetan Calendar" (after Cornu, Lochen Dharmaśrī
// and Kunkyen Tenpe Nyima), Men-Tsee-Khang / FPMT practice calendars. `q: true` marks an item whose
// date or meaning differs between lineages, or that Hoshun should confirm with the teacher.
(function () {
  // every month, by lunar day
  const MONTHLY = {
    8: [{ t: '藥師佛日・度母日', d: '初八。多以藥師佛或度母為主修，各傳承所說不一。', q: true }],
    10: [{ t: '蓮師日', d: '初十，蓮花生大士日。宜修蓮師祈請、會供；格魯派多於此日修上師供。' }],
    15: [{ t: '滿月・阿彌陀佛日', d: '十五，滿月，佛陀日。宜誦經、持咒、放生、受持八關齋戒。' }],
    25: [{ t: '空行母日', d: '廿五，空行母聚會之日。宜修會供、空行法。' }],
    29: [{ t: '護法日', d: '廿九，護法日。宜修護法供、煨桑。' }],
    30: [{ t: '新月・釋迦牟尼佛日', d: '三十，新月，佛陀日。宜誦經、持咒、受持八關齋戒。' }],
  };
  // once a year, key 'month-day'; big: one of the 四大節日
  const ANNUAL = {
    '1-1': [{ t: '藏曆新年（洛薩）', d: '藏曆正月初一。傳統上初一至初三煨桑、供養、祈願。', link: ['weisang'] }],
    '1-15': [{ t: '神變節（四大節日之一）', d: '紀念佛陀於舍衛城示現神變，降伏外道。正月初一至十五為神變期，行善功德倍增。', big: true }],
    '3-15': [{ t: '時輪金剛日', d: '佛陀宣說時輪金剛續之日（部分傳承以三月十五紀念）。', q: true }],
    '4-7': [{ t: '佛陀誕辰', d: '依部分傳承，佛陀誕生於四月初七；亦有以四月十五同時紀念誕生、成道、涅槃者。', q: true }],
    '4-15': [{ t: '薩嘎達瓦節（四大節日之一）', d: '佛陀成道、涅槃之日（部分傳承亦含誕生）。為一年中功德最殊勝之日。', big: true }],
    '5-15': [{ t: '世界煨桑節（贍部洲煨桑節）', d: '藏曆五月十五，普遍煨桑供養護法、地祇之日。', link: ['weisang'] }],
    '6-4': [{ t: '轉法輪節（四大節日之一）', d: '佛陀成道後，於鹿野苑初轉四聖諦法輪之日。', big: true }],
    '6-10': [{ t: '蓮師誕辰', d: '寧瑪派紀念蓮花生大士誕生於達納郭夏湖之日。', q: true }],
    '9-22': [{ t: '天降節（四大節日之一）', d: '佛陀於三十三天為母說法後，返回人間之日。', big: true }],
    '10-25': [{ t: '甘丹五供節（燃燈節）', d: '宗喀巴大師圓寂紀念日，格魯派點燈供養。' }],
  };
  // whole months
  const MONTHS = {
    1: { t: '神變月', d: '藏曆正月。尤其初一至十五神變期，傳統上說此時行善、持咒功德倍增（倍數說法不一）。' },
    4: { t: '薩嘎達瓦月（氐宿月）', d: '藏曆四月，佛陀誕生、成道、涅槃之月。傳統上說此月行善功德倍增（倍數說法不一），多持素、放生、持咒。' },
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
