import type { Locale } from "../locales";

// Columns: zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es.
const messages = {
  "csp.practice.title": ["CSP 练习器", "CSP Trainer", "CSP トレーナー", "CSP 練習器", "CSP 연습 도구", "Entraînement CSP", "Entrenador CSP"],
  "csp.practice.subtitle": ["按 slice 数或 case 形态练习 Square-1 CSP。选择要练习的范围，然后抽取题目。", "Practice Square-1 CSP by slice count or case shape. Choose a scope, then draw a case.", "slice 数またはケース形状で Square-1 CSP を練習できます。範囲を選んで問題を引いてください。", "按 slice 數或者 case 形態練習 Square-1 CSP。揀好範圍，再抽題。", "slice 수 또는 케이스 형태별로 Square-1 CSP를 연습하세요. 범위를 선택한 뒤 문제를 뽑으세요.", "Entraînez-vous au CSP du Square-1 par nombre de tranches ou par forme de cas. Choisissez une portée, puis tirez un cas.", "Practica CSP de Square-1 por número de cortes o forma del caso. Elige un conjunto y saca un caso."],
  "csp.practice.bySlices": ["按 slice 数", "By slice count", "slice 数", "按 slice 數", "slice 수별", "Par tranches", "Por cortes"],
  "csp.practice.byShape": ["按 case 形态", "By case shape", "ケース形状", "按 case 形態", "케이스 형태별", "Par forme", "Por forma"],
  "csp.practice.classification": ["分类方式", "Classification", "分類方法", "分類方式", "분류 방식", "Classement", "Clasificación"],
  "csp.practice.selectAll": ["全选", "Select all", "すべて選択", "全選", "전체 선택", "Tout sélectionner", "Seleccionar todo"],
  "csp.practice.selectNone": ["全不选", "Select none", "すべて解除", "全部取消", "전체 해제", "Tout désélectionner", "No seleccionar ninguno"],
  "csp.practice.invertSelection": ["反选", "Invert selection", "選択を反転", "反選", "선택 반전", "Inverser la sélection", "Invertir selección"],
  "csp.practice.newScramble": ["新打乱", "New scramble", "新しいスクランブル", "新打亂", "새 스크램블", "Nouveau mélange", "Nueva mezcla"],
  "csp.practice.repeatCase": ["重做本题", "Repeat case", "同じケース", "重做本題", "같은 케이스", "Répéter le cas", "Repetir caso"],
  "csp.practice.inspect": ["查看打乱", "Inspect", "スクランブルを見る", "查看打亂", "스크램블 보기", "Inspecter", "Inspeccionar"],
  "csp.practice.inspectTitle": ["打乱图示", "Scramble inspection", "スクランブルの確認", "打亂圖示", "스크램블 확인", "Inspection du mélange", "Vista de la mezcla"],
  "csp.practice.chooseCases": ["选择要练习的 case", "Choose cases to practice", "練習するケースを選択", "揀選要練習嘅 case", "연습할 케이스 선택", "Choisissez les cas à pratiquer", "Elige los casos que quieres practicar"],
  "csp.practice.loading": ["正在加载 CSP case…", "Loading CSP cases…", "CSP ケースを読み込み中…", "載入緊 CSP case…", "CSP 케이스 불러오는 중…", "Chargement des cas CSP…", "Cargando casos de CSP…"],
  "csp.practice.loadError": ["CSP case 加载失败，请刷新页面重试。", "Could not load CSP cases. Refresh the page to try again.", "CSP ケースを読み込めませんでした。ページを再読み込みしてください。", "載入唔到 CSP case，請重新整理頁面再試。", "CSP 케이스를 불러오지 못했습니다. 페이지를 새로고침해 주세요.", "Impossible de charger les cas CSP. Actualisez la page pour réessayer.", "No se pudieron cargar los casos de CSP. Actualiza la página para volver a intentarlo."],
  "csp.practice.noSelection": ["请先选择至少一个 case。", "Select at least one case first.", "ケースを1つ以上選択してください。", "請先揀至少一個 case。", "케이스를 하나 이상 선택하세요.", "Sélectionnez au moins un cas.", "Selecciona al menos un caso."],
  "csp.practice.selected": ["已选 {count}/{total} 个 case", "{count}/{total} cases selected", "{total} 件中 {count} 件選択", "已揀 {count}/{total} 個 case", "{total}개 중 {count}개 선택", "{count}/{total} cas sélectionnés", "{count}/{total} casos seleccionados"],
  "csp.practice.caseCount": ["{count} 个 case", "{count} cases", "{count} 件", "{count} 個 case", "{count}개 케이스", "{count} cas", "{count} casos"],
  "csp.practice.caseNameStyle": ["Case 名称风格", "Case name style", "ケース名の表示", "Case 名稱風格", "케이스 이름 표시", "Style du nom du cas", "Estilo del nombre del caso"],
  "csp.practice.caseNameOriginal": ["原ID", "Original ID", "元ID", "原ID", "원본 ID", "ID d’origine", "ID original"],
  "csp.practice.caseNameTranslated": ["译名", "Translated", "翻訳名", "譯名", "번역명", "Nom traduit", "Nombre traducido"],
  "csp.practice.slices": ["{count} 刀", "{count} slices", "{count} スライス", "{count} 刀", "{count} 슬라이스", "{count} tranches", "{count} cortes"],
  "csp.practice.odd": ["奇数", "Odd", "奇数", "奇數", "홀수", "Impair", "Impar"],
  "csp.practice.even": ["偶数", "Even", "偶数", "偶數", "짝수", "Pair", "Par"],
  "csp.practice.left": ["左{shape}", "Left {shape}", "左{shape}", "左{shape}", "왼쪽 {shape}", "{shape} gauche", "{shape} izquierdo"],
  "csp.practice.right": ["右{shape}", "Right {shape}", "右{shape}", "右{shape}", "오른쪽 {shape}", "{shape} droit", "{shape} derecho"],
  "csp.practice.shape.pairedEdges": ["成对棱边", "Paired Edges", "ペアのエッジ", "成對棱邊", "짝을 이룬 엣지", "Arêtes appariées", "Aristas emparejadas"],
  "csp.practice.shape.perpendicularEdges": ["垂直棱边", "Perpendicular Edges", "垂直なエッジ", "垂直棱邊", "수직 엣지", "Arêtes perpendiculaires", "Aristas perpendiculares"],
  "csp.practice.shape.parallelEdges": ["平行棱边", "Parallel Edges", "平行なエッジ", "平行棱邊", "평행 엣지", "Arêtes parallèles", "Aristas paralelas"],
  "csp.practice.shape.scallop": ["扇贝形", "Scallop", "ホタテ形", "扇貝形", "가리비형", "Coquille Saint-Jacques", "Vieira"],
  "csp.practice.shape.shield": ["盾牌形", "Shield", "盾形", "盾牌形", "방패형", "Bouclier", "Escudo"],
  "csp.practice.shape.fist": ["拳形", "Fist", "拳形", "拳形", "주먹형", "Poing", "Puño"],
  "csp.practice.shape.muffin": ["松饼形", "Muffin", "マフィン形", "鬆餅形", "머핀형", "Muffin", "Muffin"],
  "csp.practice.shape.kite": ["风筝形", "Kite", "凧形", "風箏形", "연형", "Cerf-volant", "Cometa"],
  "csp.practice.shape.barrel": ["桶形", "Barrel", "樽形", "桶形", "통형", "Tonneau", "Barril"],
  "csp.practice.shape.pawn": ["兵形", "Pawn", "ポーン形", "兵形", "폰형", "Pion", "Peón"],
  "csp.practice.shape.square": ["方形", "Square", "正方形", "方形", "정사각형", "Carré", "Cuadrado"],
  "csp.practice.shape.star": ["星形", "Star", "星形", "星形", "별형", "Étoile", "Estrella"],
  "csp.practice.scramble": ["打乱", "Scramble", "スクランブル", "打亂", "스크램블", "Mélange", "Mezcla"],
  "csp.practice.spaceHint": ["按空格抽取新题", "Press Space for a new case", "スペースキーで次の問題", "撳空白鍵抽新題", "스페이스바를 눌러 새 문제", "Appuyez sur Espace pour un nouveau cas", "Pulsa Espacio para un caso nuevo"],
  "csp.practice.searchShapes": ["搜索 case 形态", "Search case shapes", "ケース形状を検索", "搜尋 case 形態", "케이스 형태 검색", "Rechercher une forme de cas", "Buscar formas de caso"],
  "csp.practice.noMatches": ["没有匹配的 case。", "No matching cases.", "一致するケースがありません。", "搵唔到相符嘅 case。", "일치하는 케이스가 없습니다.", "Aucun cas correspondant.", "No hay casos coincidentes."],
  "csp.practice.caseReady": ["请判断当前形态", "Identify the case", "ケースを判別してください", "請判斷目前形態", "케이스를 확인하세요", "Identifiez le cas", "Identifica el caso"],
} satisfies Record<string, readonly [string, string, string, string, string, string, string]>;

export type CspPracticeMessageKey = keyof typeof messages;
export type CspPracticeCatalog = Record<CspPracticeMessageKey, string>;

function catalog(column: number): CspPracticeCatalog {
  return Object.fromEntries(
    Object.entries(messages).map(([key, values]) => [key, values[column]]),
  ) as CspPracticeCatalog;
}

export const cspPracticeCatalogs: Record<Locale, CspPracticeCatalog> = {
  "zh-CN": catalog(0),
  "en-US": catalog(1),
  ja: catalog(2),
  "yue-Hant-HK": catalog(3),
  ko: catalog(4),
  fr: catalog(5),
  es: catalog(6),
};
