import React, { useState, useMemo, useEffect } from 'react';
import Papa from 'papaparse';
import { podiumImageData } from './podium';

const CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vSgVt3seVZVTmjXzLG53-VxTniaUeDScWFlGO_ecBr2pGaacdE772ovvPGOclILjnIjbtaQCUGzGLKH/pub?gid=281326721&single=true&output=csv';

// ─── 시즌별 데이터 소스 (gid만 다름 = 같은 스프레드시트의 다른 탭) ───
const SEASONS = [
  {
    id: 's26-2',
    name: '26 S2',
    url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSgVt3seVZVTmjXzLG53-VxTniaUeDScWFlGO_ecBr2pGaacdE772ovvPGOclILjnIjbtaQCUGzGLKH/pub?gid=281326721&single=true&output=csv',
  },
  {
    id: 's26-1',
    name: '26 S1',
    url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSgVt3seVZVTmjXzLG53-VxTniaUeDScWFlGO_ecBr2pGaacdE772ovvPGOclILjnIjbtaQCUGzGLKH/pub?gid=2099847752&single=true&output=csv',
  },
  // 2027년 3월부터: 아래 주석 해제하고 새 시즌 CSV 링크로 교체
  // { id: 's27-1', name: '27 S1', url: '...&gid=XXXX&single=true&output=csv' },
];

function seasonWeights(today = new Date()) {
  if (today >= new Date('2027-03-01')) {
    return { 's26-1': 20, 's26-2': 30, 's27-1': 50 };
  }
  return { 's26-1': 30, 's26-2': 70 };
}

function seasonScore(winRate, kdaVal) {
  const kdaScore = Math.max(0, Math.min((kdaVal / 5) * 100, 100));
  return winRate * 0.6 + kdaScore * 0.4;
}

// 총 판수 이 미만은 팀점수 표에서 제외
const SCORE_MIN_GAMES = 10;

// 5개 포지션 순열 (120개)
function permuteIdx(n) {
  const res = [];
  const used = new Array(n).fill(false);
  const cur = [];
  const rec = () => {
    if (cur.length === n) {
      res.push(cur.slice());
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(i);
      rec();
      cur.pop();
      used[i] = false;
    }
  };
  rec();
  return res;
}
const PERM5 = permuteIdx(5);

// 10명을 두 팀(5:5)으로, 점수합 차이가 최소가 되게
function bestBalancedSplit(players, scoreOf) {
  const n = players.length;
  const half = Math.floor(n / 2);
  const restIdx = [];
  for (let i = 1; i < n; i++) restIdx.push(i);
  let best = null;
  const choose = (start, chosen) => {
    if (chosen.length === half - 1) {
      const inA = new Set([0, ...chosen]);
      const A = [];
      const B = [];
      players.forEach((p, i) => (inA.has(i) ? A : B).push(p));
      const sa = A.reduce((t, p) => t + scoreOf(p), 0);
      const sb = B.reduce((t, p) => t + scoreOf(p), 0);
      const diff = Math.abs(sa - sb);
      if (
        !best ||
        diff < best.diff ||
        (diff === best.diff && Math.random() < 0.3)
      ) {
        best = { A, B, sa, sb, diff };
      }
      return;
    }
    for (let i = start; i < restIdx.length; i++) {
      chosen.push(restIdx[i]);
      choose(i + 1, chosen);
      chosen.pop();
    }
  };
  choose(0, []);
  return best;
}

// 한 팀(5명)에 포지션 배정: 숙련도 최대 + 잠긴 포지션 회피
function assignPositions(team, affinityOf, lockedOf) {
  let best = null;
  let bestAny = null;
  PERM5.forEach((perm) => {
    let score = 0;
    let ok = true;
    for (let pi = 0; pi < 5; pi++) {
      const player = team[pi];
      const pos = POSITION_ORDER[perm[pi]];
      if (lockedOf(player).includes(pos)) ok = false;
      score += affinityOf(player, pos);
    }
    if (!bestAny || score > bestAny.score) bestAny = { perm, score };
    if (ok && (!best || score > best.score)) best = { perm, score };
  });
  const chosen = best || bestAny;
  const out = team.map((player, pi) => ({
    name: player.name,
    score: player.score,
    pos: POSITION_ORDER[chosen.perm[pi]],
    relaxed: !best,
  }));
  out.sort(
    (a, b) => POSITION_ORDER.indexOf(a.pos) - POSITION_ORDER.indexOf(b.pos)
  );
  return out;
}

const CHAMP_MAP = {
  가렌: 'Garen',
  갈리오: 'Galio',
  갱플랭크: 'Gangplank',
  그라가스: 'Gragas',
  그레이브즈: 'Graves',
  나르: 'Gnar',
  나미: 'Nami',
  나서스: 'Nasus',
  노틸러스: 'Nautilus',
  녹턴: 'Nocturne',
  누누와윌럼프: 'Nunu',
  누누: 'Nunu',
  니달리: 'Nidalee',
  니코: 'Neeko',
  닐라: 'Nilah',
  다리우스: 'Darius',
  다이애나: 'Diana',
  드레이븐: 'Draven',
  라이즈: 'Ryze',
  라칸: 'Rakan',
  람머스: 'Rammus',
  럭스: 'Lux',
  럼블: 'Rumble',
  '레나타 글라스크': 'Renata',
  레넥톤: 'Renekton',
  레오나: 'Leona',
  렉사이: 'RekSai',
  렐: 'Rell',
  렝가: 'Rengar',
  렌가: 'Rengar',
  루시안: 'Lucian',
  룰루: 'Lulu',
  르블랑: 'Leblanc',
  리신: 'LeeSin',
  리븐: 'Riven',
  리산드라: 'Lissandra',
  릴리아: 'Lillia',
  마스터이: 'MasterYi',
  마오카이: 'Maokai',
  말자하: 'Malzahar',
  말파이트: 'Malphite',
  모데카이저: 'Mordekaiser',
  모르가나: 'Morgana',
  문도박사: 'DrMundo',
  미스포츈: 'MissFortune',
  밀리오: 'Milio',
  바드: 'Bard',
  바루스: 'Varus',
  바이: 'Vi',
  베이가: 'Veigar',
  베인: 'Vayne',
  벨베스: 'Belveth',
  벨코즈: 'Velkoz',
  볼리베어: 'Volibear',
  브라움: 'Braum',
  브라이어: 'Briar',
  브랜드: 'Brand',
  블라디미르: 'Vladimir',
  블리츠크랭크: 'Blitzcrank',
  비에고: 'Viego',
  빅토르: 'Viktor',
  뽀삐: 'Poppy',
  사미라: 'Samira',
  사이온: 'Sion',
  사일러스: 'Sylas',
  샤코: 'Shaco',
  세나: 'Senna',
  세라핀: 'Seraphine',
  세주아니: 'Sejuani',
  세트: 'Sett',
  소나: 'Sona',
  소라카: 'Soraka',
  쉔: 'Shen',
  쉬바나: 'Shyvana',
  스웨인: 'Swain',
  스카너: 'Skarner',
  스몰더: 'Smolder',
  시비르: 'Sivir',
  신짜오: 'XinZhao',
  신드라: 'Syndra',
  신지드: 'Singed',
  쓰레쉬: 'Thresh',
  아리: 'Ahri',
  아무무: 'Amumu',
  아우렐리온솔: 'AurelionSol',
  아이번: 'Ivern',
  아지르: 'Azir',
  아칼리: 'Akali',
  아크샨: 'Akshan',
  아트록스: 'Aatrox',
  아펠리오스: 'Aphelios',
  알리스타: 'Alistar',
  애니: 'Annie',
  애니비아: 'Anivia',
  애쉬: 'Ashe',
  야스오: 'Yasuo',
  에코: 'Ekko',
  엘리스: 'Elise',
  오공: 'MonkeyKing',
  오리아나: 'Orianna',
  오른: 'Ornn',
  올라프: 'Olaf',
  요네: 'Yone',
  요릭: 'Yorick',
  우디르: 'Udyr',
  우르곳: 'Urgot',
  워윅: 'Warwick',
  유미: 'Yuumi',
  이렐리아: 'Irelia',
  이이브린: 'Evelynn',
  이즈리얼: 'Ezreal',
  일라오이: 'Illaoi',
  자르반4세: 'JarvanIV',
  자야: 'Xayah',
  자크: 'Zac',
  잔나: 'Janna',
  잭스: 'Jax',
  제드: 'Zed',
  제라스: 'Xerath',
  제이스: 'Jayce',
  조이: 'Zoe',
  직스: 'Ziggs',
  진: 'Jhin',
  질리언: 'Zilean',
  징크스: 'Jinx',
  초가스: 'Chogath',
  카르마: 'Karma',
  카밀: 'Camille',
  카사딘: 'Kassadin',
  카서스: 'Karthus',
  카시오페아: 'Cassiopeia',
  카이사: 'Kaisa',
  카직스: 'Khazix',
  카타리나: 'Katarina',
  칼리스타: 'Kalista',
  케넨: 'Kennen',
  케이틀린: 'Caitlyn',
  케인: 'Kayn',
  케일: 'Kayle',
  코그모: 'KogMaw',
  코르키: 'Corki',
  퀸: 'Quinn',
  크산테: 'KSante',
  클레드: 'Kled',
  키아나: 'Qiyana',
  킨드레드: 'Kindred',
  타릭: 'Taric',
  탈리야: 'Taliyah',
  탈론: 'Talon',
  탐켄치: 'TahmKench',
  트런들: 'Trundle',
  트리스타나: 'Tristana',
  트린다미어: 'Tryndamere',
  '트위스티드 페이트': 'TwistedFate',
  트위치: 'Twitch',
  티모: 'Teemo',
  파이크: 'Pyke',
  판테온: 'Pantheon',
  피들스틱: 'Fiddlesticks',
  피오라: 'Fiora',
  피즈: 'Fizz',
  하이머딩거: 'Heimerdinger',
  헤카림: 'Hecarim',
  흐웨이: 'Hwei',
  암베사: 'Ambessa',
  멜: 'Mel',
  나피리: 'Naafiri',
  이블린: 'Evelynn',
  자이라: 'Zyra',
  벡스: 'Vex',
  그웬: 'Gwen',
  로크: 'Locke',
  자헨: 'Zaahen',
  유나라: 'Yunara',
  오로라: 'Aurora',
};

const DDRAGON = 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/';
const champImg = (kor) => {
  const eng = CHAMP_MAP[kor];
  return eng ? `${DDRAGON}${eng}.png` : null;
};

const FONT =
  "'JetBrains Mono','SF Mono','Cascadia Code','D2Coding','Courier New',monospace";

const MIN_GAMES = 5;
const POSITION_ORDER = ['TOP', 'JUG', 'MID', 'ADC', 'SUP'];
const POS_COLOR = {
  TOP: '#f97316',
  JUG: '#22c55e',
  MID: '#3b82f6',
  ADC: '#a855f7',
  SUP: '#ec4899',
};

function kda(k, d, a) {
  return d === 0 ? (k + a).toFixed(2) + '★' : ((k + a) / d).toFixed(2);
}
function kdaNum(k, d, a) {
  return d === 0 ? k + a : (k + a) / d;
}

// "2026. 10. 11" / "2026-10-11" / "2026.10.11" 등 어떤 구분자든 연·월·일 파싱
function parseDateKey(s) {
  const m = String(s).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!m) return 0;
  return +m[1] * 10000 + +m[2] * 100 + +m[3];
}
// 화면 표시용 짧은 라벨 "10.11"
function mdLabel(s) {
  const m = String(s).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${+m[2]}.${+m[3]}` : String(s);
}

// ─── 화면 폭 추적 (반응형) ───
function useWindowWidth() {
  const [width, setWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

function detectColumnMap(headers) {
  const map = {};
  const patterns = {
    date: [/날짜/i, /date/i],
    pos: [/포지션/i, /pos/i, /position/i],
    champ: [/챔피언/i, /champ/i, /champion/i],
    nick: [/닉네임/i, /닉/i, /nick/i],
    name: [/이름/i, /실명/i, /name/i],
    result: [/결과/i, /승패/i, /result/i],
    k: [/킬/i, /^k$/i, /kills/i],
    d: [/데스/i, /^d$/i, /deaths/i],
    a: [/어시/i, /^a$/i, /assists/i],
  };
  headers.forEach((h, idx) => {
    const trimmed = h.trim();
    for (const [key, regexList] of Object.entries(patterns)) {
      if (regexList.some((r) => r.test(trimmed))) {
        map[key] = idx;
        break;
      }
    }
  });
  ['date', 'pos', 'champ', 'nick', 'name', 'result', 'k', 'd', 'a'].forEach(
    (key, idx) => {
      if (map[key] === undefined) map[key] = idx;
    }
  );
  map.nick = 3;
  return map;
}

function parseCSV(csvText) {
  const result = Papa.parse(csvText.trim(), { skipEmptyLines: true });
  const rows = result.data;
  if (rows.length < 2) return [];
  const headers = rows[0];
  const colMap = detectColumnMap(headers);
  return rows
    .slice(1)
    .map((row) => {
      const r = row.slice(0, 10);
      return {
        date: (r[colMap.date] || '').trim(),
        pos: (r[colMap.pos] || '').trim().toUpperCase(),
        champ: (r[colMap.champ] || '').trim(),
        nick: (r[colMap.nick] || '').trim(),
        name: (r[colMap.name] || '').trim(),
        result: (r[colMap.result] || '').trim(),
        k: parseInt(r[colMap.k], 10) || 0,
        d: parseInt(r[colMap.d], 10) || 0,
        a: parseInt(r[colMap.a], 10) || 0,
      };
    })
    .filter((r) => r.date && r.pos && r.name);
}

function buildTeams(RAW_DATA) {
  const byDate = {};
  RAW_DATA.forEach((r) => {
    if (!byDate[r.date]) byDate[r.date] = [];
    byDate[r.date].push(r);
  });
  const teams = [];
  Object.values(byDate).forEach((rows) => {
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      if (chunk.length === 10) {
        teams.push({
          players: chunk.slice(0, 5),
          won: chunk[0].result === '승',
        });
        teams.push({
          players: chunk.slice(5, 10),
          won: chunk[5].result === '승',
        });
      }
    }
  });
  return teams;
}

function buildGames(RAW_DATA) {
  const byDate = {};
  RAW_DATA.forEach((r) => {
    if (!byDate[r.date]) byDate[r.date] = [];
    byDate[r.date].push(r);
  });
  const games = [];
  Object.values(byDate).forEach((rows) => {
    for (let i = 0; i < rows.length; i += 10) {
      const chunk = rows.slice(i, i + 10);
      if (chunk.length === 10) {
        games.push({
          team1: chunk.slice(0, 5),
          team2: chunk.slice(5, 10),
          team1Won: chunk[0].result === '승',
        });
      }
    }
  });
  return games;
}

function Spinner() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '60vh',
        gap: '16px',
      }}
    >
      <div
        style={{
          width: '48px',
          height: '48px',
          border: '3px solid #1e2d4a',
          borderTop: '3px solid #00d4ff',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <div style={{ color: '#5d7599', fontSize: '11px', letterSpacing: '3px' }}>
        LOADING DATA...
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function ErrorMsg({ msg, onRetry }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '60vh',
        gap: '12px',
      }}
    >
      <div style={{ fontSize: '32px' }}>⚠️</div>
      <div style={{ color: '#ef4444', fontSize: '12px', letterSpacing: '2px' }}>
        데이터 로드 실패
      </div>
      <div
        style={{
          color: '#5d7599',
          fontSize: '11px',
          maxWidth: '320px',
          textAlign: 'center',
        }}
      >
        {msg}
      </div>
      <button
        onClick={onRetry}
        style={{
          marginTop: '8px',
          padding: '10px 22px',
          background: '#00d4ff22',
          border: '1px solid #00d4ff',
          color: '#00d4ff',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '11px',
          fontFamily: 'inherit',
          letterSpacing: '1px',
        }}
      >
        다시 시도
      </button>
    </div>
  );
}

export default function App() {
  const [rawData, setRawData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [tab, setTab] = useState('overview');
  const [sortKey, setSortKey] = useState('winRate');
  const [chemySort, setChemySort] = useState('winRate');
  const [chemyFilter, setChemyFilter] = useState('all');
  const [rivalFilter, setRivalFilter] = useState('all');
  const [champSort, setChampSort] = useState('games');
  const [seasonRaw, setSeasonRaw] = useState({});
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [seasonErr, setSeasonErr] = useState(null);
  const [teamChecked, setTeamChecked] = useState({});
  const [teamResult, setTeamResult] = useState(null);
  const [wonPos, setWonPos] = useState({});

  const winW = useWindowWidth();
  const isMobile = winW < 640;
  const isNarrow = winW < 420;

  const fetchData = () => {
    setLoading(true);
    setError(null);
    fetch(CSV_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        const parsed = parseCSV(text);
        if (parsed.length === 0)
          throw new Error(
            '파싱된 데이터가 없습니다. 시트 형식을 확인해주세요.'
          );
        setRawData(parsed);
        setLastUpdated(new Date().toLocaleTimeString('ko-KR'));
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchData();
  }, []);

  const fetchSeasons = () => {
    setSeasonLoading(true);
    setSeasonErr(null);
    Promise.all(
      SEASONS.map((s) =>
        fetch(s.url)
          .then((r) => {
            if (!r.ok) throw new Error(`${s.name} HTTP ${r.status}`);
            return r.text();
          })
          .then((t) => [s.id, parseCSV(t)])
      )
    )
      .then((pairs) => {
        const m = {};
        pairs.forEach(([id, rows]) => (m[id] = rows));
        setSeasonRaw(m);
        setSeasonLoading(false);
      })
      .catch((e) => {
        setSeasonErr(e.message);
        setSeasonLoading(false);
      });
  };

  useEffect(() => {
    if (
      (tab === 'score' || tab === 'teams') &&
      !seasonLoading &&
      !seasonErr &&
      Object.keys(seasonRaw).length === 0
    ) {
      fetchSeasons();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const teams = useMemo(() => buildTeams(rawData), [rawData]);
  const games = useMemo(() => buildGames(rawData), [rawData]);

  // 날짜별 MVP
  const mvpByDate = useMemo(() => {
    const byDate = {};
    rawData.forEach((r) => {
      if (!byDate[r.date]) byDate[r.date] = [];
      byDate[r.date].push(r);
    });

    return (
      Object.entries(byDate)
        .map(([date, rows]) => {
          const best = rows.reduce((prev, curr) =>
            kdaNum(curr.k, curr.d, curr.a) > kdaNum(prev.k, prev.d, prev.a)
              ? curr
              : prev
          );
          return { date, mvp: best, kdaStr: kda(best.k, best.d, best.a) };
        })
        // 날짜를 연·월·일 숫자로 변환해 오름차순 정렬
        .sort((a, b) => parseDateKey(a.date) - parseDateKey(b.date))
    );
  }, [rawData]);

  // ─── 앙숙: 사람 vs 사람 단위로 집계, 포지션별 세부 전적 포함 ───
  const rivalPairs = useMemo(() => {
    const map = {};
    games.forEach(({ team1, team2, team1Won }) => {
      POSITION_ORDER.forEach((pos) => {
        const p1 = team1.find((p) => p.pos === pos);
        const p2 = team2.find((p) => p.pos === pos);
        if (!p1 || !p2) return;

        const sorted = [p1.name, p2.name].sort();
        const key = sorted.join('||');

        if (!map[key]) {
          map[key] = {
            a: sorted[0],
            b: sorted[1],
            games: 0,
            aWins: 0,
            byPos: {},
          };
        }

        if (!map[key].byPos[pos]) {
          map[key].byPos[pos] = { games: 0, aWins: 0 };
        }

        map[key].games++;
        map[key].byPos[pos].games++;

        const aInTeam1 = team1.some((p) => p.name === map[key].a);
        if ((aInTeam1 && team1Won) || (!aInTeam1 && !team1Won)) {
          map[key].aWins++;
          map[key].byPos[pos].aWins++;
        }
      });
    });

    return Object.values(map)
      .map((p) => ({
        ...p,
        bWins: p.games - p.aWins,
        aWinRate: (p.aWins / p.games) * 100,
        dominance: Math.abs(p.aWins - (p.games - p.aWins)),
      }))
      .sort((a, b) => b.dominance - a.dominance || b.games - a.games);
  }, [games]);

  const allPlayerStats = useMemo(() => {
    const map = {};
    rawData.forEach((r) => {
      if (!map[r.name])
        map[r.name] = {
          name: r.name,
          nick: r.nick,
          wins: 0,
          losses: 0,
          k: 0,
          d: 0,
          a: 0,
          games: 0,
          positions: {},
          champs: {},
          posWins: {},
          posLosses: {},
          champDetails: {},
        };
      const p = map[r.name];
      if (r.result === '승') p.wins++;
      else p.losses++;
      p.k += r.k;
      p.d += r.d;
      p.a += r.a;
      p.games++;
      p.positions[r.pos] = (p.positions[r.pos] || 0) + 1;
      p.champs[r.champ] = (p.champs[r.champ] || 0) + 1;
      if (r.result === '승') p.posWins[r.pos] = (p.posWins[r.pos] || 0) + 1;
      else p.posLosses[r.pos] = (p.posLosses[r.pos] || 0) + 1;
      if (!p.champDetails[r.champ])
        p.champDetails[r.champ] = {
          wins: 0,
          losses: 0,
          k: 0,
          d: 0,
          a: 0,
          games: 0,
        };
      const cd = p.champDetails[r.champ];
      if (r.result === '승') cd.wins++;
      else cd.losses++;
      cd.k += r.k;
      cd.d += r.d;
      cd.a += r.a;
      cd.games++;
    });
    return Object.values(map).map((p) => {
      const topChamp = Object.entries(p.champs).sort(
        (a, b) => b[1] - a[1]
      )[0]?.[0];
      const mc = topChamp ? p.champDetails[topChamp] : null;
      return {
        ...p,
        winRate: (p.wins / (p.wins + p.losses)) * 100,
        avgK: p.k / p.games,
        avgD: p.d / p.games,
        avgA: p.a / p.games,
        kdaVal: kdaNum(p.k, p.d, p.a),
        kdaStr: kda(p.k, p.d, p.a),
        mainPos:
          Object.entries(p.positions).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          '-',
        mostChamp: topChamp || '-',
        mostChampStat: mc
          ? {
              winRate: (mc.wins / mc.games) * 100,
              kdaStr: kda(mc.k, mc.d, mc.a),
              games: mc.games,
              pickRate: (mc.games / p.games) * 100,
            }
          : null,
      };
    });
  }, [rawData]);

  const playerStats = useMemo(
    () => allPlayerStats.filter((p) => p.games >= MIN_GAMES),
    [allPlayerStats]
  );
  const excludedCount = allPlayerStats.length - playerStats.length;
  const rankedPlayers = useMemo(
    () => playerStats.filter((p) => p.games >= 15),
    [playerStats]
  );

  // ─── 시즌 가중 실력 점수 (이름 기준으로 시즌 합산) ───
  const scoreRows = useMemo(() => {
    const ids = SEASONS.map((s) => s.id).filter((id) => seasonRaw[id]);
    if (ids.length === 0) return [];
    const weights = seasonWeights();
    const perSeason = {};
    ids.forEach((id) => {
      const agg = {};
      seasonRaw[id].forEach((r) => {
        if (!r.name) return;
        const a =
          agg[r.name] ||
          (agg[r.name] = { w: 0, l: 0, k: 0, d: 0, a: 0, games: 0 });
        if (r.result === '승') a.w++;
        else a.l++;
        a.k += r.k;
        a.d += r.d;
        a.a += r.a;
        a.games++;
      });
      perSeason[id] = agg;
    });
    const names = new Set();
    ids.forEach((id) =>
      Object.keys(perSeason[id]).forEach((n) => names.add(n))
    );
    const rows = [];
    names.forEach((name) => {
      const seasons = [];
      let wsum = 0;
      let acc = 0;
      let totalGames = 0;
      ids.forEach((id) => {
        const a = perSeason[id][name];
        if (!a || a.games === 0) return;
        const wr = (a.w / a.games) * 100;
        const kv = kdaNum(a.k, a.d, a.a);
        const sc = seasonScore(wr, kv);
        const w = weights[id] || 0;
        seasons.push({
          id,
          name: SEASONS.find((s) => s.id === id).name,
          wr,
          kdaStr: kda(a.k, a.d, a.a),
          games: a.games,
          weight: w,
        });
        wsum += w;
        acc += sc * w;
        totalGames += a.games;
      });
      if (wsum === 0 || seasons.length === 0) return;
      rows.push({ name, score: acc / wsum, seasons, totalGames });
    });
    return rows
      .filter((r) => r.totalGames >= SCORE_MIN_GAMES)
      .sort((x, y) => y.score - x.score);
  }, [seasonRaw]);

  // 포지션 숙련도 (전 시즌 합산 판수)
  const posAffinity = useMemo(() => {
    const m = {};
    Object.values(seasonRaw).forEach((rows) => {
      rows.forEach((r) => {
        if (!r.name || !r.pos) return;
        const a = m[r.name] || (m[r.name] = {});
        a[r.pos] = (a[r.pos] || 0) + 1;
      });
    });
    return m;
  }, [seasonRaw]);

  const generateTeams = () => {
    const picked = scoreRows.filter((p) => teamChecked[p.name]);
    if (picked.length < 10) {
      setTeamResult({
        error: `참가자를 10명 이상 체크하세요 (현재 ${picked.length}명)`,
      });
      return;
    }
    const pool = [...picked];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const play = pool.slice(0, 10);
    const bench = pool.slice(10).map((p) => p.name);
    const split = bestBalancedSplit(play, (p) => p.score);
    const toTeam = (arr) =>
      arr
        .map((pl) => ({ name: pl.name, score: pl.score }))
        .sort((a, b) => b.score - a.score);
    setTeamResult({
      teamA: toTeam(split.A),
      teamB: toTeam(split.B),
      bench,
      scoreA: split.sa,
      scoreB: split.sb,
    });
  };

  const recordWin = (which) => {
    if (!teamResult || teamResult.error) return;
    const winners = which === 'A' ? teamResult.teamA : teamResult.teamB;
    setWonPos((prev) => {
      const next = { ...prev };
      winners.forEach((pl) => {
        const set = new Set(next[pl.name] || []);
        set.add(pl.pos);
        next[pl.name] = [...set];
      });
      return next;
    });
    setTeamResult(null);
  };

  const resetSession = () => {
    setWonPos({});
    setTeamResult(null);
  };

  const chemyPairs = useMemo(() => {
    const map = {};
    teams.forEach(({ players, won }) => {
      const names = players.map((p) => p.name);
      for (let i = 0; i < names.length; i++)
        for (let j = i + 1; j < names.length; j++) {
          const key = [names[i], names[j]].sort().join('||');
          if (!map[key])
            map[key] = { a: names[i], b: names[j], games: 0, wins: 0 };
          map[key].games++;
          if (won) map[key].wins++;
        }
    });
    return Object.values(map).map((p) => ({
      ...p,
      winRate: (p.wins / p.games) * 100,
    }));
  }, [teams]);

  const sortedChemy = useMemo(() => {
    let list = [...chemyPairs];
    if (chemyFilter !== 'all')
      list = list.filter((p) => p.a === chemyFilter || p.b === chemyFilter);
    return list.sort((a, b) => {
      if (chemySort === 'winRate') return b.winRate - a.winRate;
      if (chemySort === 'games') return b.games - a.games;
      if (chemySort === 'wins') return b.wins - a.wins;
      return 0;
    });
  }, [chemyPairs, chemySort, chemyFilter]);

  const filteredRivals = useMemo(() => {
    if (rivalFilter === 'all') return rivalPairs;
    const f = rivalFilter.trim();
    return rivalPairs.filter((p) => p.a.trim() === f || p.b.trim() === f);
  }, [rivalPairs, rivalFilter]);

  const allNames = useMemo(
    () => [...new Set(rawData.map((r) => r.name))].sort(),
    [rawData]
  );

  const sorted = useMemo(
    () =>
      [...allPlayerStats].sort((a, b) => {
        if (sortKey === 'winRate') return b.winRate - a.winRate;
        if (sortKey === 'kda') return b.kdaVal - a.kdaVal;
        if (sortKey === 'kills') return b.avgK - a.avgK;
        if (sortKey === 'games') return b.games - a.games;
        return 0;
      }),
    [allPlayerStats, sortKey]
  );

  const champStats = useMemo(() => {
    const map = {};
    rawData.forEach((r) => {
      if (!map[r.champ])
        map[r.champ] = {
          champ: r.champ,
          wins: 0,
          losses: 0,
          k: 0,
          d: 0,
          a: 0,
          games: 0,
        };
      const c = map[r.champ];
      if (r.result === '승') c.wins++;
      else c.losses++;
      c.k += r.k;
      c.d += r.d;
      c.a += r.a;
      c.games++;
    });
    return Object.values(map)
      .map((c) => ({
        ...c,
        winRate: (c.wins / c.games) * 100,
        kdaVal: kdaNum(c.k, c.d, c.a),
      }))
      .sort((a, b) => b.games - a.games);
  }, [rawData]);

  const sortedChamps = useMemo(() => {
    const list = [...champStats];
    if (champSort === 'winRate')
      return list.sort((a, b) => b.winRate - a.winRate || b.games - a.games);
    if (champSort === 'kda')
      return list.sort((a, b) => b.kdaVal - a.kdaVal || b.games - a.games);
    return list.sort(
      (a, b) => b.games - a.games || b.wins - a.wins || b.winRate - a.winRate
    );
  }, [champStats, champSort]);

  const posStats = useMemo(() => {
    const map = {};
    POSITION_ORDER.forEach(
      (p) =>
        (map[p] = { pos: p, wins: 0, losses: 0, k: 0, d: 0, a: 0, games: 0 })
    );
    rawData.forEach((r) => {
      const p = map[r.pos];
      if (!p) return;
      if (r.result === '승') p.wins++;
      else p.losses++;
      p.k += r.k;
      p.d += r.d;
      p.a += r.a;
      p.games++;
    });
    return Object.values(map).map((p) => ({
      ...p,
      winRate: p.games ? (p.wins / p.games) * 100 : 0,
      avgK: p.games ? p.k / p.games : 0,
      avgA: p.games ? p.a / p.games : 0,
      kdaVal: kdaNum(p.k, p.d, p.a),
    }));
  }, [rawData]);

  const dateStats = useMemo(() => {
    const map = {};
    rawData.forEach((r) => {
      if (!map[r.date]) map[r.date] = { date: r.date, rows: 0 };
      map[r.date].rows++;
    });
    // 한 게임 = 10명(10행) 기록 → 실제 게임 수는 행 수 / 10
    return Object.values(map)
      .map((d) => ({ date: d.date, games: Math.round(d.rows / 10) }))
      .sort((a, b) => parseDateKey(a.date) - parseDateKey(b.date));
  }, [rawData]);

  // ─── 재미 통계 / 어워드 (5게임 이상 대상) ───
  const funStats = useMemo(() => {
    const pool = playerStats;
    if (pool.length === 0)
      return {
        awards: [],
        bestWin: [],
        worstLose: [],
        upsets: [],
        perfectChamps: [],
        cursedChamps: [],
      };

    const statByName = {};
    allPlayerStats.forEach((p) => (statByName[p.name] = p));

    const argbest = (arr, fn, dir = 'max') =>
      arr.reduce((b, c) =>
        (dir === 'max' ? fn(c) > fn(b) : fn(c) < fn(b)) ? c : b
      );

    // KDA 기복(표준편차)
    const kser = {};
    rawData.forEach((r) => {
      (kser[r.name] = kser[r.name] || []).push(kdaNum(r.k, r.d, r.a));
    });
    const stdevOf = (xs) => {
      if (xs.length < 2) return 0;
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    };
    const sdByName = {};
    pool.forEach((p) => (sdByName[p.name] = stdevOf(kser[p.name] || [])));

    // 운 지수(랭크 기반): 승률 순위가 KDA 순위보다 높으면 버스 탑승
    const byWin = [...pool].sort((a, b) => b.winRate - a.winRate);
    const byKda = [...pool].sort((a, b) => b.kdaVal - a.kdaVal);
    const winRank = {};
    const kdaRank = {};
    byWin.forEach((p, i) => (winRank[p.name] = i));
    byKda.forEach((p, i) => (kdaRank[p.name] = i));
    const luckOf = (p) => kdaRank[p.name] - winRank[p.name];
    const champCount = (p) => Object.keys(p.champs).length;

    const topKill = argbest(pool, (p) => p.avgK);
    const wall = argbest(pool, (p) => p.avgD, 'min');
    const feeder = argbest(pool, (p) => p.avgD);
    const warder = argbest(pool, (p) => p.avgA);
    const busRider = argbest(pool, luckOf);
    const tragicAce = argbest(pool, luckOf, 'min');
    const steady = argbest(pool, (p) => sdByName[p.name], 'min');
    const coaster = argbest(pool, (p) => sdByName[p.name]);
    const generalist = argbest(pool, champCount);
    const otp = argbest(pool, (p) =>
      p.mostChampStat ? p.mostChampStat.pickRate : 0
    );

    // 나는 잘했다상: 패배 경기 평균 KDA 최고
    const lossAgg = {};
    rawData.forEach((r) => {
      if (r.result === '승') return;
      const o = (lossAgg[r.name] = lossAgg[r.name] || {
        k: 0,
        d: 0,
        a: 0,
        n: 0,
      });
      o.k += r.k;
      o.d += r.d;
      o.a += r.a;
      o.n++;
    });
    const lossCand = pool.filter((p) => (lossAgg[p.name]?.n || 0) >= 2);
    const iDidWell = lossCand.length
      ? argbest(lossCand, (p) =>
          kdaNum(lossAgg[p.name].k, lossAgg[p.name].d, lossAgg[p.name].a)
        )
      : null;

    const awards = [
      {
        emoji: '💣',
        title: '폭격기',
        desc: '평균 킬 1위',
        name: topKill.name,
        valStr: topKill.avgK.toFixed(1) + ' 킬',
        color: '#ff6b35',
      },
      {
        emoji: '🧱',
        title: '철벽',
        desc: '평균 데스 최소',
        name: wall.name,
        valStr: wall.avgD.toFixed(1) + ' 데스',
        color: '#00d4ff',
      },
      {
        emoji: '🎁',
        title: '택배기사',
        desc: '평균 데스 최다',
        name: feeder.name,
        valStr: feeder.avgD.toFixed(1) + ' 데스',
        color: '#ef4444',
      },
      {
        emoji: '🧚',
        title: '와드요정',
        desc: '평균 어시 1위',
        name: warder.name,
        valStr: warder.avgA.toFixed(1) + ' 어시',
        color: '#a855f7',
      },
      {
        emoji: '🚌',
        title: '버스 탑승객',
        desc: '실력 대비 승률 호강',
        name: busRider.name,
        valStr: '승률 ' + busRider.winRate.toFixed(0) + '%',
        color: '#00ff88',
      },
      {
        emoji: '😢',
        title: '비운의 에이스',
        desc: '실력 대비 승률 박복',
        name: tragicAce.name,
        valStr: 'KDA ' + tragicAce.kdaStr,
        color: '#ffd700',
      },
      {
        emoji: '🎯',
        title: '꾸준왕',
        desc: 'KDA 기복 최소',
        name: steady.name,
        valStr: '편차 ' + sdByName[steady.name].toFixed(2),
        color: '#22c55e',
      },
      {
        emoji: '🎢',
        title: '롤러코스터',
        desc: 'KDA 기복 최대',
        name: coaster.name,
        valStr: '편차 ' + sdByName[coaster.name].toFixed(2),
        color: '#ec4899',
      },
      {
        emoji: '🧠',
        title: '만능형',
        desc: '사용 챔프 최다',
        name: generalist.name,
        valStr: champCount(generalist) + '종',
        color: '#3b82f6',
      },
      {
        emoji: '📌',
        title: '원챔 장인',
        desc: '주력픽 의존 최고',
        name: otp.name,
        valStr: otp.mostChampStat
          ? otp.mostChampStat.pickRate.toFixed(0) + '%'
          : '-',
        color: '#f97316',
      },
    ];

    awards.push({
      emoji: '🎖️',
      title: '공로상',
      desc: '내전 운영·데이터 관리',
      name: '김영진',
      valStr: '운영진',
      color: '#00d4ff',
    });
    if (iDidWell) {
      const l = lossAgg[iDidWell.name];
      awards.push({
        emoji: '😤',
        title: '나는 잘했다상',
        desc: '져도 빛난 KDA (패배 경기)',
        name: iDidWell.name,
        valStr: 'KDA ' + kda(l.k, l.d, l.a) + ` (${l.n}패)`,
        color: '#fbbf24',
      });
    }

    // 시간순 경기 재구성 → 연승/연패, 이변
    const byDate = {};
    rawData.forEach((r) => {
      (byDate[r.date] = byDate[r.date] || []).push(r);
    });
    const dates = Object.keys(byDate).sort(
      (a, b) => parseDateKey(a) - parseDateKey(b)
    );
    const orderedGames = [];
    dates.forEach((date) => {
      const rows = byDate[date];
      for (let i = 0; i < rows.length; i += 10) {
        const chunk = rows.slice(i, i + 10);
        if (chunk.length === 10)
          orderedGames.push({
            date,
            team1: chunk.slice(0, 5),
            team2: chunk.slice(5, 10),
            team1Won: chunk[0].result === '승',
          });
      }
    });

    const seq = {};
    orderedGames.forEach((g) => {
      g.team1.forEach((p) =>
        (seq[p.name] = seq[p.name] || []).push(g.team1Won)
      );
      g.team2.forEach((p) =>
        (seq[p.name] = seq[p.name] || []).push(!g.team1Won)
      );
    });
    const streakList = Object.entries(seq).map(([name, arr]) => {
      let maxW = 0;
      let maxL = 0;
      let cw = 0;
      let cl = 0;
      arr.forEach((w) => {
        if (w) {
          cw++;
          cl = 0;
          if (cw > maxW) maxW = cw;
        } else {
          cl++;
          cw = 0;
          if (cl > maxL) maxL = cl;
        }
      });
      return { name, maxW, maxL, games: arr.length };
    });
    const bestWin = [...streakList]
      .sort((a, b) => b.maxW - a.maxW)
      .slice(0, 5)
      .filter((s) => s.maxW >= 2);
    const worstLose = [...streakList]
      .sort((a, b) => b.maxL - a.maxL)
      .slice(0, 5)
      .filter((s) => s.maxL >= 2);

    // 이변의 밤: 시즌 평균 승률이 낮은 팀이 이긴 경기
    const teamWr = (team) =>
      team.reduce((s, p) => s + (statByName[p.name]?.winRate || 0), 0) /
      team.length;
    const upsets = orderedGames
      .map((g) => {
        const a1 = teamWr(g.team1);
        const a2 = teamWr(g.team2);
        const strongIs1 = a1 >= a2;
        const weakerWon = strongIs1 !== g.team1Won;
        const winners = (g.team1Won ? g.team1 : g.team2).map((p) => p.name);
        const losers = (g.team1Won ? g.team2 : g.team1).map((p) => p.name);
        return {
          date: g.date,
          weakerWon,
          gap: Math.abs(a1 - a2),
          winners,
          losers,
        };
      })
      .filter((u) => u.weakerWon && u.gap > 0)
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 5);

    const perfectChamps = champStats
      .filter((c) => c.games >= 2 && c.winRate === 100)
      .slice(0, 8);
    const cursedChamps = champStats
      .filter((c) => c.games >= 2 && c.winRate === 0)
      .slice(0, 8);

    return { awards, bestWin, worstLose, upsets, perfectChamps, cursedChamps };
  }, [rawData, allPlayerStats, playerStats, champStats]);

  const maxKDA = Math.max(...allPlayerStats.map((p) => p.kdaVal), 1);
  const dateRange =
    dateStats.length >= 2
      ? `${dateStats[0].date} — ${dateStats[dateStats.length - 1].date}`
      : dateStats[0]?.date || '';

  const padX = isMobile ? '16px' : '28px';
  const bodyPad = isMobile ? '16px 14px' : '20px 28px';

  const S = {
    wrap: {
      background: '#0a0e1a',
      minHeight: '100vh',
      color: '#e2e8f0',
      fontFamily: FONT,
      overflowX: 'hidden',
      maxWidth: '100%',
    },
    card: {
      background: '#0d1224',
      border: '1px solid #1e2d4a',
      borderRadius: '8px',
      padding: isMobile ? '12px' : '16px',
    },
    label: {
      fontSize: '11px',
      color: '#5d7599',
      letterSpacing: '2px',
      textTransform: 'uppercase',
      marginBottom: '8px',
    },
  };

  const chemyColor = (wr) =>
    wr >= 80
      ? '#00ff88'
      : wr >= 60
      ? '#00d4ff'
      : wr >= 40
      ? '#ffd700'
      : '#ef4444';
  const chemyBg = (wr) =>
    wr >= 80
      ? '#00ff8822'
      : wr >= 60
      ? '#00d4ff22'
      : wr >= 40
      ? '#ffd70022'
      : '#ef444422';
  const chemyLabel = (wr) =>
    wr >= 80
      ? '🔥 환상의 듀오'
      : wr >= 60
      ? '✅ 좋은 케미'
      : wr >= 40
      ? '➖ 보통'
      : '💀 환상의 앙숙';

  // 승률 강조색: 70%+ 엘리트(민트) / 50%+ 양호(시안) / 그 외(레드)
  const wrColor = (wr) =>
    wr >= 70 ? '#00ff88' : wr >= 50 ? '#00d4ff' : '#ef4444';
  const wrGrad = (wr) =>
    wr >= 70
      ? 'linear-gradient(90deg,#00ff88,#00a86b)'
      : wr >= 50
      ? 'linear-gradient(90deg,#00d4ff,#0066cc)'
      : 'linear-gradient(90deg,#ef4444,#991b1b)';

  return (
    <div style={S.wrap}>
      {/* 전역 스타일 (리셋 + 트랜지션) */}
      <style>{`
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; }
        img { max-width: 100%; }
        button, select { transition: background .15s ease, color .15s ease, border-color .15s ease, transform .1s ease; }
        button:active { transform: scale(0.97); }
        .lol-card { transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
        @media (hover: hover) {
          .lol-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,0.35); }
          .lol-tab:hover { color: #9fe8ff !important; }
        }
        .lol-scroll::-webkit-scrollbar { height: 6px; }
        .lol-scroll::-webkit-scrollbar-thumb { background: #1e2d4a; border-radius: 3px; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      {/* 헤더 */}
      <div
        style={{
          background: 'linear-gradient(135deg,#0a0e1a,#1a1f35,#0d1224)',
          borderBottom: '1px solid #1e2d4a',
          padding: isMobile ? '16px' : '20px 28px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            opacity: 0.03,
            backgroundImage:
              'repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 0,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 0,transparent 40px)',
          }}
        />
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '6px',
                height: isMobile ? '24px' : '28px',
                background: 'linear-gradient(180deg,#00d4ff,#0066cc)',
                borderRadius: '2px',
                flexShrink: 0,
              }}
            />
            <div>
              <div
                style={{
                  fontSize: isMobile ? '15px' : '18px',
                  fontWeight: 'bold',
                  letterSpacing: isMobile ? '2px' : '4px',
                  color: '#00d4ff',
                }}
              >
                Team1988. 2026 Season2
              </div>
              <div
                style={{
                  fontSize: '10px',
                  color: '#5d7599',
                  letterSpacing: '1px',
                  marginTop: '2px',
                }}
              >
                {dateRange} &nbsp;|&nbsp; {games.length}게임 &nbsp;|&nbsp;
                <span style={{ color: '#00d4ff' }}>
                  {' '}
                  {allPlayerStats.length}명 참여
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              background: '#00d4ff11',
              border: '1px solid #00d4ff44',
              color: loading ? '#5d7599' : '#00d4ff',
              padding: '8px 14px',
              borderRadius: '4px',
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: '10px',
              fontFamily: 'inherit',
              letterSpacing: '1px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                animation: loading ? 'spin 0.8s linear infinite' : 'none',
              }}
            >
              ↻
            </span>
            {loading ? 'LOADING...' : '새로고침'}
            {lastUpdated && !loading && (
              <span style={{ color: '#5d7599', fontSize: '9px' }}>
                ({lastUpdated})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 탭 (상단 고정) */}
      <div
        className="lol-scroll"
        style={{
          display: 'flex',
          borderBottom: '1px solid #1e2d4a',
          background: '#080c18',
          padding: `0 ${padX}`,
          overflowX: 'auto',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        {[
          { key: 'overview', label: '개요' },
          { key: 'players', label: '선수별' },
          { key: 'chemy', label: '🤝 케미' },
          { key: 'champs', label: '챔피언' },
          { key: 'positions', label: '포지션' },
          { key: 'rivals', label: '⚔️ 앙숙' },
          { key: 'score', label: '📊 팀점수' },
          { key: 'teams', label: '🎲 팀짜기' },
          { key: 'awards', label: '🏆 어워드' },
        ].map((t) => (
          <button
            key={t.key}
            className="lol-tab"
            onClick={() => setTab(t.key)}
            style={{
              background: 'none',
              border: 'none',
              color: tab === t.key ? '#00d4ff' : '#5d7599',
              padding: isMobile ? '14px 13px' : '12px 16px',
              cursor: 'pointer',
              fontSize: '11px',
              letterSpacing: '1px',
              fontFamily: 'inherit',
              borderBottom:
                tab === t.key ? '2px solid #00d4ff' : '2px solid transparent',
              textTransform: 'uppercase',
              fontWeight: tab === t.key ? 'bold' : 'normal',
              whiteSpace: 'nowrap',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 본문 */}
      <div style={{ padding: bodyPad }}>
        {loading && <Spinner />}
        {!loading && error && <ErrorMsg msg={error} onRetry={fetchData} />}
        {!loading && !error && (
          <>
            {excludedCount > 0 && tab === 'overview' && (
              <div
                style={{
                  background: '#1a1500',
                  border: '1px solid #ffd70033',
                  borderRadius: '6px',
                  padding: '8px 14px',
                  marginBottom: '16px',
                  fontSize: '10px',
                  color: '#ffd700',
                  letterSpacing: '1px',
                  lineHeight: 1.5,
                }}
              >
                ⚠ 5경기 미만 {excludedCount}명 선수 데이터는 일부 개요 통계에서
                제외됩니다.
              </div>
            )}

            {/* ───── 개요 ───── */}
            {tab === 'overview' && (
              <div>
                <div
                  className="overview-container"
                  style={{ marginBottom: '24px' }}
                >
                  <h2
                    style={{
                      color: '#fff',
                      marginBottom: '12px',
                      fontSize: isMobile ? '1.2rem' : '1.5rem',
                      fontWeight: 'bold',
                    }}
                  >
                    2026-1 Season Rankings
                  </h2>
                  <div className="podium-banner">
                    <img
                      src={podiumImageData}
                      alt="2026-1 Season Rankings Podium"
                      style={{
                        width: '100%',
                        maxHeight: '450px',
                        objectFit: 'contain',
                        borderRadius: '8px',
                      }}
                    />
                  </div>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3,1fr)',
                    gap: isMobile ? '8px' : '12px',
                    marginBottom: '16px',
                  }}
                >
                  {[
                    {
                      label: '최고 승률',
                      val: rankedPlayers.length
                        ? Math.max(
                            ...rankedPlayers.map((p) => p.winRate)
                          ).toFixed(0) + '%'
                        : '-',
                      sub: [...rankedPlayers].sort(
                        (a, b) => b.winRate - a.winRate
                      )[0]?.name,
                      color: '#00d4ff',
                    },
                    {
                      label: '최고 KDA',
                      val:
                        [...rankedPlayers].sort(
                          (a, b) => b.kdaVal - a.kdaVal
                        )[0]?.kdaStr || '-',
                      sub: [...rankedPlayers].sort(
                        (a, b) => b.kdaVal - a.kdaVal
                      )[0]?.name,
                      color: '#ffd700',
                    },
                    {
                      label: '최다 킬/게임',
                      val: [...playerStats]
                        .sort((a, b) => b.avgK - a.avgK)[0]
                        ?.avgK.toFixed(1),
                      sub: [...playerStats].sort((a, b) => b.avgK - a.avgK)[0]
                        ?.name,
                      color: '#ff6b35',
                    },
                  ].map((s, i) => (
                    <div
                      key={i}
                      className="lol-card"
                      style={{
                        ...S.card,
                        border: `1px solid ${s.color}22`,
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          width: '50px',
                          height: '50px',
                          background: `radial-gradient(circle at 100% 0%,${s.color}15,transparent 70%)`,
                        }}
                      />
                      <div
                        style={{
                          ...S.label,
                          fontSize: isNarrow ? '9px' : '11px',
                          letterSpacing: isNarrow ? '0.5px' : '2px',
                        }}
                      >
                        {s.label}
                      </div>
                      <div
                        style={{
                          fontSize: isMobile ? '19px' : '24px',
                          fontWeight: 'bold',
                          color: s.color,
                        }}
                      >
                        {s.val}
                      </div>
                      <div
                        style={{
                          fontSize: isNarrow ? '11px' : '12px',
                          color: '#8899aa',
                          marginTop: '4px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {s.sub}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 날짜별 MVP */}
                <div style={{ ...S.card, marginBottom: '16px' }}>
                  <div
                    style={{
                      ...S.label,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span>날짜별 MVP</span>
                    <span style={{ color: '#ffd700', fontSize: '10px' }}>
                      KDA 기준 최고 성적
                    </span>
                  </div>
                  <div
                    className="lol-scroll"
                    style={{
                      display: 'flex',
                      gap: '8px',
                      overflowX: 'auto',
                      paddingBottom: '4px',
                    }}
                  >
                    {mvpByDate.map(({ date, mvp, kdaStr }) => (
                      <div
                        key={date}
                        style={{
                          background: '#0a0e1a',
                          border: '1px solid #ffd70033',
                          borderRadius: '8px',
                          padding: '10px 14px',
                          minWidth: '130px',
                          flexShrink: 0,
                          position: 'relative',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            width: '40px',
                            height: '40px',
                            background:
                              'radial-gradient(circle at 100% 0%,#ffd70015,transparent 70%)',
                          }}
                        />
                        <div
                          style={{
                            fontSize: '9px',
                            color: '#5d7599',
                            letterSpacing: '1px',
                            marginBottom: '6px',
                          }}
                        >
                          {mdLabel(date)}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          {champImg(mvp.champ) && (
                            <img
                              src={champImg(mvp.champ)}
                              alt={mvp.champ}
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '5px',
                                border: '1px solid #ffd70055',
                                flexShrink: 0,
                              }}
                              onError={(e) => (e.target.style.display = 'none')}
                            />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '12px',
                                fontWeight: 'bold',
                                color: '#ffd700',
                              }}
                            >
                              👑 {mvp.name}
                            </div>
                            <div
                              style={{
                                fontSize: '9px',
                                color: '#5d7599',
                                marginTop: '2px',
                              }}
                            >
                              {mvp.champ}
                            </div>
                            <div
                              style={{
                                fontSize: '10px',
                                color: '#e2e8f0',
                                marginTop: '1px',
                              }}
                            >
                              KDA {kdaStr}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 회차별 게임 수 (꺾은선 추이) */}
                <div style={{ ...S.card, marginBottom: '16px' }}>
                  <div
                    style={{
                      ...S.label,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span>회차별 게임 수</span>
                    <span style={{ color: '#5d7599', fontSize: '10px' }}>
                      총 {dateStats.length}회차
                    </span>
                  </div>
                  {(() => {
                    const n = dateStats.length;
                    if (n === 0) return null;
                    const max = Math.max(...dateStats.map((x) => x.games), 1);
                    const padL = 18;
                    const padR = 18;
                    const padTop = 18;
                    const padBottom = 22;
                    const chartH = 70;
                    const minStep = isMobile ? 34 : 48;
                    const cardPad = isMobile ? 12 : 16;
                    const bodyPadX = isMobile ? 14 : 28;
                    const availW = Math.max(
                      winW - bodyPadX * 2 - cardPad * 2 - 2,
                      240
                    );
                    const naturalW = padL + padR + minStep * Math.max(n - 1, 1);
                    const W = Math.max(naturalW, availW);
                    const H = padTop + chartH + padBottom;
                    const stepX = n > 1 ? (W - padL - padR) / (n - 1) : 0;
                    const xAt = (i) => (n === 1 ? W / 2 : padL + stepX * i);
                    const yAt = (g) => padTop + chartH - (g / max) * chartH;
                    const pts = dateStats.map((d, i) => ({
                      x: xAt(i),
                      y: yAt(d.games),
                      g: d.games,
                      date: d.date,
                    }));
                    const linePath = pts
                      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`)
                      .join(' ');
                    const areaPath =
                      pts.length > 1
                        ? `M${pts[0].x},${padTop + chartH} ` +
                          pts.map((p) => `L${p.x},${p.y}`).join(' ') +
                          ` L${pts[pts.length - 1].x},${padTop + chartH} Z`
                        : '';
                    return (
                      <div className="lol-scroll" style={{ overflowX: 'auto' }}>
                        <svg
                          width={W}
                          height={H}
                          viewBox={`0 0 ${W} ${H}`}
                          style={{ display: 'block' }}
                        >
                          <defs>
                            <linearGradient
                              id="gamesLineGrad"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor="#00d4ff"
                                stopOpacity="0.28"
                              />
                              <stop
                                offset="100%"
                                stopColor="#00d4ff"
                                stopOpacity="0"
                              />
                            </linearGradient>
                          </defs>
                          {areaPath && (
                            <path d={areaPath} fill="url(#gamesLineGrad)" />
                          )}
                          {pts.length > 1 && (
                            <path
                              d={linePath}
                              fill="none"
                              stroke="#00d4ff"
                              strokeWidth="2"
                              strokeLinejoin="round"
                              strokeLinecap="round"
                            />
                          )}
                          {pts.map((p, i) => (
                            <g key={i}>
                              <title>
                                {p.date} · {p.g}게임
                              </title>
                              <circle
                                cx={p.x}
                                cy={p.y}
                                r="3.5"
                                fill="#0a0e1a"
                                stroke="#00d4ff"
                                strokeWidth="2"
                              />
                              <text
                                x={p.x}
                                y={p.y - 9}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="bold"
                                fill="#e2e8f0"
                                fontFamily={FONT}
                              >
                                {p.g}
                              </text>
                              <text
                                x={p.x}
                                y={H - 6}
                                textAnchor="middle"
                                fontSize="10"
                                fill="#5d7599"
                                fontFamily={FONT}
                              >
                                {i + 1}
                              </text>
                            </g>
                          ))}
                        </svg>
                      </div>
                    );
                  })()}
                </div>

                {/* 승률 순위 */}
                <div style={S.card}>
                  <div
                    style={{
                      ...S.label,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span>승률 순위</span>
                    <span style={{ color: '#ffd700', fontSize: '10px' }}>
                      5경기 이상 {playerStats.length}명
                    </span>
                  </div>
                  {(() => {
                    const ranked = [...playerStats].sort(
                      (a, b) =>
                        (a.games >= 15 ? 0 : 1) - (b.games >= 15 ? 0 : 1) ||
                        b.winRate - a.winRate
                    );
                    return ranked.map((p, i) => {
                      const under = p.games < 15;
                      const medal = !under && i < 3;
                      const showDivider =
                        under && (i === 0 || ranked[i - 1].games >= 15);
                      return (
                        <React.Fragment key={p.name}>
                          {showDivider && (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '12px 0 6px',
                                color: '#5d7599',
                                fontSize: '9px',
                                letterSpacing: '1px',
                              }}
                            >
                              <div
                                style={{
                                  flex: 1,
                                  height: '1px',
                                  background: '#1e2d4a',
                                }}
                              />
                              15게임 미만
                              <div
                                style={{
                                  flex: 1,
                                  height: '1px',
                                  background: '#1e2d4a',
                                }}
                              />
                            </div>
                          )}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: isNarrow ? '7px' : '10px',
                              padding: '8px 0',
                              borderBottom: '1px solid #1a2030',
                              opacity: under ? 0.6 : 1,
                            }}
                          >
                            <div
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '50%',
                                background:
                                  medal && i === 0
                                    ? '#ffd700'
                                    : medal && i === 1
                                    ? '#aaa'
                                    : medal && i === 2
                                    ? '#cd7f32'
                                    : '#1e2d4a',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10px',
                                fontWeight: 'bold',
                                color: medal ? '#000' : '#5d7599',
                                flexShrink: 0,
                              }}
                            >
                              {i + 1}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '13px',
                                  fontWeight: 'bold',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {p.name}
                              </div>
                              <div
                                style={{ fontSize: '10px', color: '#5d7599' }}
                              >
                                {p.mainPos}
                              </div>
                            </div>
                            {!isNarrow && (
                              <div
                                style={{ width: isMobile ? '60px' : '90px' }}
                              >
                                <div
                                  style={{
                                    height: '3px',
                                    background: '#1e2d4a',
                                    borderRadius: '2px',
                                    overflow: 'hidden',
                                  }}
                                >
                                  <div
                                    style={{
                                      height: '100%',
                                      width: `${p.winRate}%`,
                                      background: wrGrad(p.winRate),
                                    }}
                                  />
                                </div>
                              </div>
                            )}
                            <div
                              style={{
                                width: '38px',
                                textAlign: 'right',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                color: wrColor(p.winRate),
                                flexShrink: 0,
                              }}
                            >
                              {p.winRate.toFixed(0)}%
                            </div>
                            <div
                              style={{
                                width: '42px',
                                textAlign: 'right',
                                fontSize: '11px',
                                color: '#ffd700',
                                flexShrink: 0,
                              }}
                            >
                              {p.kdaStr}
                            </div>
                            <div
                              style={{
                                width: isNarrow ? '42px' : '48px',
                                textAlign: 'right',
                                fontSize: isNarrow ? '10px' : '11px',
                                color: '#8899aa',
                                flexShrink: 0,
                              }}
                            >
                              {p.games}게임
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    });
                  })()}
                </div>
              </div>
            )}

            {/* ───── 선수별 ───── */}
            {tab === 'players' && (
              <div>
                <div
                  className="lol-scroll"
                  style={{
                    display: 'flex',
                    gap: '6px',
                    marginBottom: '14px',
                    flexWrap: 'wrap',
                  }}
                >
                  {[
                    { key: 'winRate', label: '승률순' },
                    { key: 'kda', label: 'KDA순' },
                    { key: 'kills', label: '킬순' },
                    { key: 'games', label: '게임수순' },
                  ].map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setSortKey(s.key)}
                      style={{
                        background: sortKey === s.key ? '#00d4ff22' : '#0d1224',
                        border: `1px solid ${
                          sortKey === s.key ? '#00d4ff' : '#1e2d4a'
                        }`,
                        color: sortKey === s.key ? '#00d4ff' : '#5d7599',
                        padding: '7px 13px',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '10px',
                        letterSpacing: '1px',
                        fontFamily: 'inherit',
                        textTransform: 'uppercase',
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  {sorted.map((p, i) => (
                    <div
                      key={p.name}
                      className="lol-card"
                      style={{
                        ...S.card,
                        display: 'grid',
                        gridTemplateColumns: isNarrow
                          ? '22px 1fr auto'
                          : '28px 1fr auto',
                        gap: isNarrow ? '8px' : '12px',
                        alignItems: 'center',
                      }}
                    >
                      {/* 순위 */}
                      <div
                        style={{
                          color: '#5d7599',
                          fontSize: '16px',
                          fontWeight: 'bold',
                          textAlign: 'center',
                        }}
                      >
                        {i + 1}
                      </div>

                      {/* 메인 정보 (중앙) */}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            marginBottom: '4px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span
                            style={{ fontSize: '13px', fontWeight: 'bold' }}
                          >
                            {p.name}
                          </span>
                          <span style={{ fontSize: '10px', color: '#5d7599' }}>
                            @{p.nick}
                          </span>
                          <span
                            style={{
                              fontSize: '10px',
                              padding: '1px 5px',
                              background: POS_COLOR[p.mainPos] + '22',
                              color: POS_COLOR[p.mainPos],
                              border: `1px solid ${POS_COLOR[p.mainPos]}44`,
                              borderRadius: '3px',
                            }}
                          >
                            {p.mainPos}
                          </span>
                        </div>

                        {/* 전체 요약 통계 */}
                        <div
                          style={{
                            display: 'flex',
                            gap: '10px',
                            fontSize: '10px',
                            color: '#8899aa',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span
                            style={{
                              color: p.wins > p.losses ? '#22c55e' : '#ef4444',
                            }}
                          >
                            {p.wins}W {p.losses}L
                          </span>
                          <span>
                            킬 {p.avgK.toFixed(1)} / 데스 {p.avgD.toFixed(1)} /
                            어시 {p.avgA.toFixed(1)}
                          </span>
                        </div>

                        {/* 포지션별 상세 승패 */}
                        <div
                          style={{
                            display: 'flex',
                            gap: '4px',
                            flexWrap: 'wrap',
                            marginTop: '6px',
                          }}
                        >
                          {POSITION_ORDER.map((pos) => {
                            const w = p.posWins[pos] || 0;
                            const l = p.posLosses[pos] || 0;
                            if (w + l === 0) return null;
                            return (
                              <div
                                key={pos}
                                style={{
                                  fontSize: '9px',
                                  padding: '1px 5px',
                                  background: '#0a0e1a',
                                  border: `1px solid ${POS_COLOR[pos]}33`,
                                  borderRadius: '3px',
                                  color: '#8899aa',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <span
                                  style={{
                                    color: POS_COLOR[pos],
                                    fontWeight: 'bold',
                                    marginRight: '3px',
                                  }}
                                >
                                  {pos}
                                </span>
                                {w}승 {l}패
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* 우측 주력픽 정보 */}
                      <div
                        style={{
                          textAlign: 'right',
                          minWidth: isNarrow ? '72px' : '95px',
                        }}
                      >
                        {champImg(p.mostChamp) && (
                          <img
                            src={champImg(p.mostChamp)}
                            alt={p.mostChamp}
                            style={{
                              width: isMobile ? '38px' : '44px',
                              height: isMobile ? '38px' : '44px',
                              borderRadius: '6px',
                              border: `2px solid ${wrColor(p.winRate)}44`,
                              marginBottom: '4px',
                              display: 'block',
                              marginLeft: 'auto',
                            }}
                            onError={(e) => (e.target.style.display = 'none')}
                          />
                        )}
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 'bold',
                            color: wrColor(p.winRate),
                          }}
                        >
                          {p.winRate.toFixed(0)}%
                          {p.mostChampStat && (
                            <span
                              style={{
                                fontSize: '10px',
                                color: `${wrColor(p.mostChampStat.winRate)}88`,
                                fontWeight: 'normal',
                              }}
                            >
                              ({p.mostChampStat.winRate.toFixed(0)}%)
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: '#ffd700' }}>
                          {p.kdaStr}
                          {p.mostChampStat && (
                            <span
                              style={{ fontSize: '10px', color: '#ffd70088' }}
                            >
                              ({p.mostChampStat.kdaStr})
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '10px', color: '#5d7599' }}>
                          {p.games}게임
                          {p.mostChampStat && (
                            <span style={{ fontSize: '9px' }}>
                              ({p.mostChampStat.games}게임)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ───── 케미 ───── */}
            {tab === 'chemy' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    gap: '8px',
                    marginBottom: '16px',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <div
                    style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}
                  >
                    {[
                      { key: 'winRate', label: '승률순' },
                      { key: 'games', label: '게임수순' },
                      { key: 'wins', label: '승리수순' },
                    ].map((s) => (
                      <button
                        key={s.key}
                        onClick={() => setChemySort(s.key)}
                        style={{
                          background:
                            chemySort === s.key ? '#00d4ff22' : '#0d1224',
                          border: `1px solid ${
                            chemySort === s.key ? '#00d4ff' : '#1e2d4a'
                          }`,
                          color: chemySort === s.key ? '#00d4ff' : '#5d7599',
                          padding: '7px 11px',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '10px',
                          fontFamily: 'inherit',
                          textTransform: 'uppercase',
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={chemyFilter}
                    onChange={(e) => setChemyFilter(e.target.value)}
                    style={{
                      background: '#0d1224',
                      border: '1px solid #1e2d4a',
                      color: '#e2e8f0',
                      padding: '7px 10px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="all">전체 선수</option>
                    {allNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#5d7599',
                      marginLeft: 'auto',
                    }}
                  >
                    1게임 이상 함께한 조합 {sortedChemy.length}쌍
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  {sortedChemy.map((pair, i) => {
                    const wr = pair.winRate;
                    const col = chemyColor(wr);
                    const bg = chemyBg(wr);
                    return (
                      <div
                        key={pair.a + '||' + pair.b}
                        className="lol-card"
                        style={{
                          background: bg,
                          border: `1px solid ${col}44`,
                          borderRadius: '8px',
                          padding: isMobile ? '10px 12px' : '12px 16px',
                          display: 'grid',
                          gridTemplateColumns: isNarrow
                            ? '22px 1fr auto'
                            : '28px 1fr auto',
                          gap: isNarrow ? '8px' : '12px',
                          alignItems: 'center',
                        }}
                      >
                        <div
                          style={{
                            color: '#5d7599',
                            fontSize: '14px',
                            fontWeight: 'bold',
                            textAlign: 'center',
                          }}
                        >
                          {i + 1}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            minWidth: 0,
                          }}
                        >
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 'bold',
                              color: '#e2e8f0',
                            }}
                          >
                            {pair.a}
                          </span>
                          <span style={{ fontSize: '12px', color: col }}>
                            +
                          </span>
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 'bold',
                              color: '#e2e8f0',
                            }}
                          >
                            {pair.b}
                          </span>
                          <span
                            style={{
                              fontSize: '10px',
                              color: col,
                              padding: '1px 6px',
                              border: `1px solid ${col}44`,
                              borderRadius: '10px',
                              background: `${col}11`,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {chemyLabel(wr)}
                          </span>
                        </div>
                        <div
                          style={{
                            textAlign: 'right',
                            minWidth: isNarrow ? '72px' : '90px',
                          }}
                        >
                          <div
                            style={{
                              fontSize: '20px',
                              fontWeight: 'bold',
                              color: col,
                            }}
                          >
                            {wr.toFixed(0)}%
                          </div>
                          <div style={{ fontSize: '10px', color: '#5d7599' }}>
                            {pair.wins}승 {pair.games - pair.wins}패 (
                            {pair.games}게임)
                          </div>
                          <div
                            style={{
                              marginTop: '4px',
                              height: '3px',
                              background: '#1e2d4a',
                              borderRadius: '2px',
                            }}
                          >
                            <div
                              style={{
                                height: '100%',
                                width: `${wr}%`,
                                background: col,
                                borderRadius: '2px',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ───── 챔피언 ───── */}
            {tab === 'champs' && (
              <div>
                <div
                  className="lol-scroll"
                  style={{
                    display: 'flex',
                    gap: '6px',
                    marginBottom: '12px',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  {[
                    { key: 'games', label: '많이한순' },
                    { key: 'winRate', label: '승률순' },
                    { key: 'kda', label: 'KDA순' },
                  ].map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setChampSort(s.key)}
                      style={{
                        background:
                          champSort === s.key ? '#00d4ff22' : '#0d1224',
                        border: `1px solid ${
                          champSort === s.key ? '#00d4ff' : '#1e2d4a'
                        }`,
                        color: champSort === s.key ? '#00d4ff' : '#5d7599',
                        padding: '7px 13px',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '10px',
                        letterSpacing: '1px',
                        fontFamily: 'inherit',
                        textTransform: 'uppercase',
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#5d7599',
                      marginLeft: 'auto',
                    }}
                  >
                    전체 {champStats.length}개
                  </span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isNarrow
                      ? '1fr'
                      : 'repeat(auto-fill,minmax(160px,1fr))',
                    gap: '8px',
                  }}
                >
                  {sortedChamps.map((c) => (
                    <div key={c.champ} className="lol-card" style={S.card}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          marginBottom: '8px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            minWidth: 0,
                          }}
                        >
                          {champImg(c.champ) && (
                            <img
                              src={champImg(c.champ)}
                              alt={c.champ}
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: '5px',
                                border: '1px solid #1e2d4a',
                                flexShrink: 0,
                              }}
                              onError={(e) => (e.target.style.display = 'none')}
                            />
                          )}
                          <div
                            style={{
                              fontSize: '13px',
                              fontWeight: 'bold',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {c.champ}
                          </div>
                        </div>
                        <div
                          style={{
                            fontSize: '15px',
                            fontWeight: 'bold',
                            color: wrColor(c.winRate),
                            flexShrink: 0,
                          }}
                        >
                          {c.winRate.toFixed(0)}%
                        </div>
                      </div>
                      <div
                        style={{
                          height: '3px',
                          background: '#1e2d4a',
                          borderRadius: '2px',
                          marginBottom: '6px',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${c.winRate}%`,
                            background: wrGrad(c.winRate),
                            borderRadius: '2px',
                          }}
                        />
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '10px',
                          color: '#5d7599',
                        }}
                      >
                        <span>
                          {c.wins}W {c.losses}L ({c.games}게임)
                        </span>
                        <span style={{ color: '#ffd700' }}>
                          KDA {c.kdaVal.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ───── 포지션 ───── */}
            {tab === 'positions' && (
              <div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile
                      ? 'repeat(2,1fr)'
                      : 'repeat(5,1fr)',
                    gap: '10px',
                    marginBottom: '16px',
                  }}
                >
                  {posStats.map((p) => (
                    <div
                      key={p.pos}
                      className="lol-card"
                      style={{
                        ...S.card,
                        border: `1px solid ${POS_COLOR[p.pos]}33`,
                        textAlign: 'center',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: 'bold',
                          color: POS_COLOR[p.pos],
                          marginBottom: '10px',
                          letterSpacing: '2px',
                        }}
                      >
                        {p.pos}
                      </div>
                      <div
                        style={{
                          fontSize: '11px',
                          color: '#8899aa',
                          marginBottom: '2px',
                        }}
                      >
                        KDA
                      </div>
                      <div
                        style={{
                          fontSize: isMobile ? '18px' : '20px',
                          fontWeight: 'bold',
                          color: '#ffd700',
                          marginBottom: '6px',
                        }}
                      >
                        {p.kdaVal.toFixed(2)}
                      </div>
                      <div style={{ fontSize: '11px', color: '#8899aa' }}>
                        평균킬{' '}
                        <span style={{ color: '#e2e8f0' }}>
                          {p.avgK.toFixed(1)}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#8899aa' }}>
                        평균어시{' '}
                        <span style={{ color: '#e2e8f0' }}>
                          {p.avgA.toFixed(1)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: '9px',
                          color: '#5d7599',
                          marginTop: '6px',
                        }}
                      >
                        {p.games}게임
                      </div>
                    </div>
                  ))}
                </div>
                <div style={S.card}>
                  <div
                    style={{
                      ...S.label,
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <span>선수별 포지션 분포</span>
                    <span style={{ color: '#00d4ff' }}>
                      전체 {allPlayerStats.length}명 표시
                    </span>
                  </div>
                  {allPlayerStats
                    .sort((a, b) => b.games - a.games)
                    .map((p) => (
                      <div
                        key={p.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '6px 0',
                          borderBottom: '1px solid #1a2030',
                        }}
                      >
                        <div
                          style={{
                            width: '64px',
                            fontSize: '11px',
                            flexShrink: 0,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {p.name}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            gap: '4px',
                            flexWrap: 'wrap',
                          }}
                        >
                          {POSITION_ORDER.map((pos) => {
                            const cnt = p.positions[pos] || 0;
                            if (!cnt) return null;
                            return (
                              <div
                                key={pos}
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '3px',
                                  fontSize: '10px',
                                  fontWeight: 'bold',
                                  background: POS_COLOR[pos] + '22',
                                  color: POS_COLOR[pos],
                                  border: `1px solid ${POS_COLOR[pos]}44`,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {pos}×{cnt}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* ───── 앙숙 ───── */}
            {tab === 'rivals' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    gap: '8px',
                    marginBottom: '16px',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <select
                    value={rivalFilter}
                    onChange={(e) => setRivalFilter(e.target.value)}
                    style={{
                      background: '#0d1224',
                      border: '1px solid #1e2d4a',
                      color: '#e2e8f0',
                      padding: '7px 10px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="all">전체 선수</option>
                    {[...new Set(rivalPairs.flatMap((p) => [p.a, p.b]))]
                      .sort()
                      .map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                  </select>
                  <span style={{ fontSize: '10px', color: '#5d7599' }}>
                    상대팀 동일 포지션 전적 · 총 격차 큰 순
                  </span>
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#5d7599',
                      marginLeft: 'auto',
                    }}
                  >
                    {filteredRivals.length}쌍
                  </span>
                </div>

                <div
                  key={rivalFilter}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  {filteredRivals.length === 0 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '40px',
                        color: '#5d7599',
                        fontSize: '12px',
                        letterSpacing: '1px',
                      }}
                    >
                      해당 선수의 동일 포지션 앙숙 데이터가 없습니다
                    </div>
                  )}

                  {filteredRivals.map((pair, i) => {
                    const total = pair.games;
                    const dominance = pair.dominance;
                    const col =
                      dominance === 0
                        ? '#ffd700'
                        : dominance >= 3
                        ? '#ef4444'
                        : '#00d4ff';
                    const bg =
                      dominance === 0
                        ? '#ffd70011'
                        : dominance >= 3
                        ? '#ef444411'
                        : '#00d4ff11';
                    const label =
                      dominance === 0
                        ? '⚖️ 팽팽한 라이벌'
                        : dominance >= 3
                        ? '💀 일방적 앙숙'
                        : '⚔️ 앙숙';

                    // 필터 선택 시 그 사람을 왼쪽에 배치
                    const f = rivalFilter.trim();
                    const meIsA = rivalFilter === 'all' || pair.a.trim() === f;
                    const myName = meIsA ? pair.a : pair.b;
                    const theirName = meIsA ? pair.b : pair.a;
                    const myWins = meIsA ? pair.aWins : pair.bWins;
                    const theirWins = meIsA ? pair.bWins : pair.aWins;
                    const myCol =
                      myWins > theirWins
                        ? '#00d4ff'
                        : myWins < theirWins
                        ? '#ef4444'
                        : '#ffd700';

                    // 포지션별 세부 전적 (플레이된 포지션만)
                    const posList = POSITION_ORDER.filter(
                      (pos) => pair.byPos[pos]
                    );

                    return (
                      <div
                        key={pair.a + '||' + pair.b}
                        className="lol-card"
                        style={{
                          background: bg,
                          border: `1px solid ${col}33`,
                          borderRadius: '10px',
                          padding: isMobile ? '12px' : '14px 16px',
                        }}
                      >
                        {/* 상단: 순위 + 이름 + 총전적 */}
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isNarrow
                              ? '22px 1fr auto'
                              : '28px 1fr auto',
                            gap: isNarrow ? '8px' : '12px',
                            alignItems: 'center',
                            marginBottom: '10px',
                          }}
                        >
                          <div
                            style={{
                              color: '#5d7599',
                              fontSize: '14px',
                              fontWeight: 'bold',
                              textAlign: 'center',
                            }}
                          >
                            {i + 1}
                          </div>

                          {/* 이름 + 배지 */}
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                                marginBottom: '4px',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '14px',
                                  fontWeight: 'bold',
                                  color: myCol,
                                }}
                              >
                                {myName}
                              </span>
                              <span
                                style={{ fontSize: '11px', color: '#5d7599' }}
                              >
                                vs
                              </span>
                              <span
                                style={{
                                  fontSize: '14px',
                                  fontWeight: 'bold',
                                  color: '#e2e8f0',
                                }}
                              >
                                {theirName}
                              </span>
                              <span
                                style={{
                                  fontSize: '10px',
                                  color: col,
                                  padding: '1px 7px',
                                  border: `1px solid ${col}44`,
                                  borderRadius: '10px',
                                  background: `${col}11`,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {label}
                              </span>
                            </div>
                            {/* 총 승패 바 */}
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '11px',
                                  color: myCol,
                                  fontWeight: 'bold',
                                  width: '16px',
                                  textAlign: 'right',
                                }}
                              >
                                {myWins}
                              </span>
                              <div
                                style={{
                                  flex: 1,
                                  height: '5px',
                                  background: '#1e2d4a',
                                  borderRadius: '3px',
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  style={{
                                    height: '100%',
                                    width: `${(myWins / total) * 100}%`,
                                    background: myCol,
                                    transition: 'width 0.3s',
                                  }}
                                />
                              </div>
                              <span
                                style={{
                                  fontSize: '11px',
                                  color: '#5d7599',
                                  width: '16px',
                                }}
                              >
                                {theirWins}
                              </span>
                            </div>
                          </div>

                          {/* 총 전적 숫자 */}
                          <div style={{ textAlign: 'right', minWidth: '58px' }}>
                            <div
                              style={{
                                fontSize: isMobile ? '18px' : '22px',
                                fontWeight: 'bold',
                                color: myCol,
                                lineHeight: 1,
                              }}
                            >
                              {myWins}-{theirWins}
                            </div>
                            <div
                              style={{
                                fontSize: '9px',
                                color: '#5d7599',
                                marginTop: '2px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              총 {total}번 격돌
                            </div>
                          </div>
                        </div>

                        {/* 하단: 포지션별 세부 전적 */}
                        {posList.length > 0 && (
                          <div
                            style={{
                              borderTop: `1px solid ${col}22`,
                              paddingTop: '10px',
                              display: 'flex',
                              gap: '6px',
                              flexWrap: 'wrap',
                            }}
                          >
                            {posList.map((pos) => {
                              const pd = pair.byPos[pos];
                              const myPosWins = meIsA
                                ? pd.aWins
                                : pd.games - pd.aWins;
                              const theirPosWins = pd.games - myPosWins;
                              const posCol =
                                myPosWins > theirPosWins
                                  ? '#00d4ff'
                                  : myPosWins < theirPosWins
                                  ? '#ef4444'
                                  : '#ffd700';
                              return (
                                <div
                                  key={pos}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    background: '#0a0e1a',
                                    border: `1px solid ${POS_COLOR[pos]}33`,
                                    borderRadius: '6px',
                                    padding: '4px 10px',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: '10px',
                                      fontWeight: 'bold',
                                      color: POS_COLOR[pos],
                                      letterSpacing: '0.5px',
                                      minWidth: '28px',
                                    }}
                                  >
                                    {pos}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      fontWeight: 'bold',
                                      color: posCol,
                                    }}
                                  >
                                    {myPosWins}승 {theirPosWins}패
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '9px',
                                      color: '#5d7599',
                                    }}
                                  >
                                    ({pd.games}게임)
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ───── 어워드 ───── */}
            {tab === 'awards' && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    color: '#5d7599',
                    marginBottom: '14px',
                    letterSpacing: '0.5px',
                  }}
                >
                  KDA 기반 재미 통계 · 수상 대상은 5게임 이상 선수
                </div>

                {/* 수상자 그리드 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isNarrow
                      ? 'repeat(2,1fr)'
                      : 'repeat(auto-fill,minmax(150px,1fr))',
                    gap: '8px',
                    marginBottom: '18px',
                  }}
                >
                  {funStats.awards.map((a) => (
                    <div
                      key={a.title}
                      className="lol-card"
                      style={{
                        ...S.card,
                        border: `1px solid ${a.color}33`,
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          width: '48px',
                          height: '48px',
                          background: `radial-gradient(circle at 100% 0%,${a.color}18,transparent 70%)`,
                        }}
                      />
                      <div style={{ fontSize: '22px', marginBottom: '4px' }}>
                        {a.emoji}
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 'bold',
                          color: a.color,
                          letterSpacing: '0.5px',
                        }}
                      >
                        {a.title}
                      </div>
                      <div
                        style={{
                          fontSize: '9px',
                          color: '#5d7599',
                          marginTop: '2px',
                        }}
                      >
                        {a.desc}
                      </div>
                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 'bold',
                          marginTop: '8px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {a.name}
                      </div>
                      <div
                        style={{
                          fontSize: '11px',
                          color: a.color,
                          marginTop: '2px',
                        }}
                      >
                        {a.valStr}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 연승 / 연패 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                    gap: '12px',
                    marginBottom: '18px',
                  }}
                >
                  <div style={S.card}>
                    <div style={S.label}>🔥 최장 연승 기록</div>
                    {funStats.bestWin.length === 0 && (
                      <div style={{ fontSize: '11px', color: '#5d7599' }}>
                        2연승 이상 기록 없음
                      </div>
                    )}
                    {funStats.bestWin.map((s, i) => (
                      <div
                        key={s.name}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 0',
                          borderBottom: '1px solid #1a2030',
                        }}
                      >
                        <span style={{ fontSize: '12px' }}>
                          <span
                            style={{ color: '#5d7599', marginRight: '8px' }}
                          >
                            {i + 1}
                          </span>
                          {s.name}
                        </span>
                        <span
                          style={{
                            fontSize: '13px',
                            fontWeight: 'bold',
                            color: '#00ff88',
                          }}
                        >
                          {s.maxW}연승
                        </span>
                      </div>
                    ))}
                  </div>
                  <div style={S.card}>
                    <div style={S.label}>💧 최장 연패 기록</div>
                    {funStats.worstLose.length === 0 && (
                      <div style={{ fontSize: '11px', color: '#5d7599' }}>
                        2연패 이상 기록 없음
                      </div>
                    )}
                    {funStats.worstLose.map((s, i) => (
                      <div
                        key={s.name}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 0',
                          borderBottom: '1px solid #1a2030',
                        }}
                      >
                        <span style={{ fontSize: '12px' }}>
                          <span
                            style={{ color: '#5d7599', marginRight: '8px' }}
                          >
                            {i + 1}
                          </span>
                          {s.name}
                        </span>
                        <span
                          style={{
                            fontSize: '13px',
                            fontWeight: 'bold',
                            color: '#ef4444',
                          }}
                        >
                          {s.maxL}연패
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 이변의 밤 */}
                <div style={{ ...S.card, marginBottom: '18px' }}>
                  <div
                    style={{
                      ...S.label,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span>⚖️ 이변의 밤</span>
                    <span style={{ color: '#5d7599', fontSize: '10px' }}>
                      약팀이 이긴 경기 · 전력차 큰 순
                    </span>
                  </div>
                  {funStats.upsets.length === 0 && (
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#5d7599',
                        padding: '8px 0',
                      }}
                    >
                      이변 경기가 없습니다
                    </div>
                  )}
                  {funStats.upsets.map((u, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '8px 0',
                        borderBottom: '1px solid #1a2030',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '4px',
                        }}
                      >
                        <span style={{ fontSize: '11px', color: '#5d7599' }}>
                          {mdLabel(u.date)}
                        </span>
                        <span style={{ fontSize: '11px', color: '#ffd700' }}>
                          평균 승률 {u.gap.toFixed(0)}%p 뒤집기
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#00ff88' }}>
                        🏆 {u.winners.join(', ')}
                      </div>
                      <div
                        style={{
                          fontSize: '11px',
                          color: '#5d7599',
                          marginTop: '3px',
                        }}
                      >
                        <span style={{ color: '#ef4444' }}>패</span>{' '}
                        {u.losers.join(', ')}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 꽁승 / 저주 챔프 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                    gap: '12px',
                  }}
                >
                  {[
                    {
                      label: '😇 꽁승 챔프',
                      sub: '2게임+ 승률 100%',
                      list: funStats.perfectChamps,
                      col: '#00ff88',
                    },
                    {
                      label: '💀 저주 챔프',
                      sub: '2게임+ 승률 0%',
                      list: funStats.cursedChamps,
                      col: '#ef4444',
                    },
                  ].map((box) => (
                    <div key={box.label} style={S.card}>
                      <div
                        style={{
                          ...S.label,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span>{box.label}</span>
                        <span style={{ color: '#5d7599', fontSize: '9px' }}>
                          {box.sub}
                        </span>
                      </div>
                      {box.list.length === 0 && (
                        <div style={{ fontSize: '11px', color: '#5d7599' }}>
                          해당 챔프 없음
                        </div>
                      )}
                      {box.list.map((c) => (
                        <div
                          key={c.champ}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '5px 0',
                          }}
                        >
                          {champImg(c.champ) && (
                            <img
                              src={champImg(c.champ)}
                              alt={c.champ}
                              style={{
                                width: '24px',
                                height: '24px',
                                borderRadius: '4px',
                                border: `1px solid ${box.col}44`,
                                flexShrink: 0,
                              }}
                              onError={(e) => (e.target.style.display = 'none')}
                            />
                          )}
                          <span
                            style={{
                              fontSize: '12px',
                              flex: 1,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {c.champ}
                          </span>
                          <span style={{ fontSize: '10px', color: '#5d7599' }}>
                            {c.games}게임
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'score' && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    color: '#5d7599',
                    marginBottom: '14px',
                    letterSpacing: '0.5px',
                    lineHeight: 1.5,
                  }}
                >
                  시즌 가중 실력 점수 · 승률 60% + KDA 40% · 최근 시즌 가중치↑
                </div>

                {seasonLoading && <Spinner />}
                {!seasonLoading && seasonErr && (
                  <ErrorMsg msg={seasonErr} onRetry={fetchSeasons} />
                )}
                {!seasonLoading && !seasonErr && (
                  <>
                    <div
                      style={{
                        ...S.card,
                        marginBottom: '14px',
                        display: 'flex',
                        gap: '8px',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '10px',
                          color: '#5d7599',
                          letterSpacing: '1px',
                          textTransform: 'uppercase',
                        }}
                      >
                        적용 가중치
                      </span>
                      {Object.entries(seasonWeights())
                        .filter(([id]) => SEASONS.some((s) => s.id === id))
                        .map(([id, w]) => (
                          <span
                            key={id}
                            style={{
                              fontSize: '11px',
                              color: '#00d4ff',
                              padding: '2px 8px',
                              borderRadius: '10px',
                              border: '1px solid #00d4ff44',
                              background: '#00d4ff11',
                            }}
                          >
                            {SEASONS.find((s) => s.id === id)?.name} {w}%
                          </span>
                        ))}
                    </div>

                    <div style={S.card}>
                      {scoreRows.length === 0 && (
                        <div style={{ fontSize: '11px', color: '#5d7599' }}>
                          불러온 데이터가 없습니다
                        </div>
                      )}
                      {scoreRows.map((p, i) => (
                        <div
                          key={p.name}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '10px 0',
                            borderBottom: '1px solid #1a2030',
                          }}
                        >
                          <div
                            style={{
                              width: '24px',
                              fontSize: '14px',
                              fontWeight: 'bold',
                              color:
                                i === 0
                                  ? '#ffd700'
                                  : i === 1
                                  ? '#aaa'
                                  : i === 2
                                  ? '#cd7f32'
                                  : '#5d7599',
                              textAlign: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {i + 1}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 'bold',
                                marginBottom: '4px',
                              }}
                            >
                              {p.name}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                gap: '6px',
                                flexWrap: 'wrap',
                              }}
                            >
                              {p.seasons.map((sea) => (
                                <span
                                  key={sea.id}
                                  style={{
                                    fontSize: '9px',
                                    color: '#8899aa',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: '#0a0e1a',
                                    border: '1px solid #1e2d4a',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  <b style={{ color: '#00d4ff' }}>{sea.name}</b>{' '}
                                  승 {sea.wr.toFixed(0)}% · KDA {sea.kdaStr} ·{' '}
                                  {sea.games}판 · {sea.weight}%
                                </span>
                              ))}
                            </div>
                          </div>
                          <div
                            style={{
                              textAlign: 'right',
                              minWidth: '56px',
                              flexShrink: 0,
                            }}
                          >
                            <div
                              style={{
                                fontSize: '20px',
                                fontWeight: 'bold',
                                color: wrColor(p.score),
                                lineHeight: 1,
                              }}
                            >
                              {p.score.toFixed(1)}
                            </div>
                            <div
                              style={{
                                fontSize: '9px',
                                color: '#5d7599',
                                marginTop: '3px',
                              }}
                            >
                              총 {p.totalGames}판
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div
                      style={{
                        fontSize: '9px',
                        color: '#5d7599',
                        marginTop: '10px',
                        lineHeight: 1.6,
                      }}
                    >
                      · 점수 = 승률×0.6 + KDA환산×0.4 (KDA 5.0 = 100점) · 시즌별
                      가중 평균 · 데이터 있는 시즌만 반영해 가중치 재정규화
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === 'teams' && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    color: '#5d7599',
                    marginBottom: '14px',
                    letterSpacing: '0.5px',
                    lineHeight: 1.5,
                  }}
                >
                  오늘 참가자 체크 → 팀 생성. 팀점수로 양 팀 밸런스를 맞춥니다.
                  (포지션은 인게임에서 알아서 — 이기면 교체)
                </div>

                {seasonLoading && <Spinner />}
                {!seasonLoading && seasonErr && (
                  <ErrorMsg msg={seasonErr} onRetry={fetchSeasons} />
                )}
                {!seasonLoading && !seasonErr && (
                  <>
                    <div style={{ ...S.card, marginBottom: '12px' }}>
                      <div
                        style={{
                          ...S.label,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span>
                          참가자 체크 (
                          {scoreRows.filter((p) => teamChecked[p.name]).length}
                          명)
                        </span>
                        <span style={{ display: 'flex', gap: '6px' }}>
                          <button
                            onClick={() => {
                              const all = {};
                              scoreRows.forEach((p) => (all[p.name] = true));
                              setTeamChecked(all);
                            }}
                            style={{
                              background: '#0d1224',
                              border: '1px solid #1e2d4a',
                              color: '#8899aa',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontSize: '9px',
                              fontFamily: 'inherit',
                            }}
                          >
                            전체선택
                          </button>
                          <button
                            onClick={() => setTeamChecked({})}
                            style={{
                              background: '#0d1224',
                              border: '1px solid #1e2d4a',
                              color: '#8899aa',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontSize: '9px',
                              fontFamily: 'inherit',
                            }}
                          >
                            해제
                          </button>
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: isNarrow
                            ? 'repeat(2,1fr)'
                            : 'repeat(auto-fill,minmax(130px,1fr))',
                          gap: '6px',
                        }}
                      >
                        {scoreRows.map((p) => {
                          const on = !!teamChecked[p.name];
                          return (
                            <button
                              key={p.name}
                              onClick={() =>
                                setTeamChecked((prev) => ({
                                  ...prev,
                                  [p.name]: !prev[p.name],
                                }))
                              }
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '7px 10px',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                                textAlign: 'left',
                                background: on ? '#00d4ff18' : '#0a0e1a',
                                border: `1px solid ${
                                  on ? '#00d4ff' : '#1e2d4a'
                                }`,
                                color: on ? '#e2e8f0' : '#5d7599',
                              }}
                            >
                              <span
                                style={{ fontSize: '12px', fontWeight: 'bold' }}
                              >
                                {on ? '✓ ' : ''}
                                {p.name}
                              </span>
                              <span
                                style={{
                                  fontSize: '10px',
                                  color: on ? '#00d4ff' : '#5d7599',
                                }}
                              >
                                {p.score.toFixed(1)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: '8px',
                        marginBottom: '14px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <button
                        onClick={generateTeams}
                        style={{
                          flex: 1,
                          minWidth: '120px',
                          background: 'linear-gradient(90deg,#00d4ff,#0066cc)',
                          border: 'none',
                          color: '#001018',
                          padding: '11px 16px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          letterSpacing: '1px',
                          fontFamily: 'inherit',
                        }}
                      >
                        팀 생성
                      </button>
                      <button
                        onClick={resetSession}
                        style={{
                          background: '#0d1224',
                          border: '1px solid #1e2d4a',
                          color: '#8899aa',
                          padding: '11px 16px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '11px',
                          fontFamily: 'inherit',
                        }}
                      >
                        세션 초기화
                      </button>
                    </div>

                    {teamResult && teamResult.error && (
                      <div
                        style={{
                          ...S.card,
                          color: '#ffd700',
                          fontSize: '12px',
                          textAlign: 'center',
                        }}
                      >
                        {teamResult.error}
                      </div>
                    )}

                    {teamResult && !teamResult.error && (
                      <>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                            gap: '12px',
                            marginBottom: '12px',
                          }}
                        >
                          {[
                            {
                              label: 'A팀',
                              team: teamResult.teamA,
                              sum: teamResult.scoreA,
                              col: '#00d4ff',
                            },
                            {
                              label: 'B팀',
                              team: teamResult.teamB,
                              sum: teamResult.scoreB,
                              col: '#ec4899',
                            },
                          ].map((t) => (
                            <div
                              key={t.label}
                              style={{
                                ...S.card,
                                border: `1px solid ${t.col}44`,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  marginBottom: '8px',
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: '14px',
                                    fontWeight: 'bold',
                                    color: t.col,
                                    letterSpacing: '1px',
                                  }}
                                >
                                  {t.label}
                                </span>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    color: '#8899aa',
                                  }}
                                >
                                  합 {t.sum.toFixed(1)}
                                </span>
                              </div>
                              {t.team.map((pl) => (
                                <div
                                  key={pl.name}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '5px 0',
                                    borderBottom: '1px solid #1a2030',
                                  }}
                                >
                                  <span
                                    style={{
                                      flex: 1,
                                      fontSize: '12px',
                                      fontWeight: 'bold',
                                    }}
                                  >
                                    {pl.name}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '10px',
                                      color: '#5d7599',
                                    }}
                                  >
                                    {pl.score.toFixed(1)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>

                        <div
                          style={{
                            textAlign: 'center',
                            fontSize: '11px',
                            color: '#5d7599',
                            marginBottom: '12px',
                          }}
                        >
                          점수차{' '}
                          {Math.abs(
                            teamResult.scoreA - teamResult.scoreB
                          ).toFixed(1)}
                        </div>

                        {teamResult.bench.length > 0 && (
                          <div
                            style={{
                              ...S.card,
                              fontSize: '11px',
                              color: '#8899aa',
                            }}
                          >
                            <span style={{ color: '#5d7599' }}>대기 </span>
                            {teamResult.bench.join(', ')}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
