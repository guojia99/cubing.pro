import type { Locale } from "../locales";

// Columns: zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es.
const messages = {
  "csp.practice.title": ["CSP 练习器", "CSP Trainer", "CSP トレーナー", "CSP 練習器", "CSP 연습 도구", "Entraînement CSP", "Entrenador CSP"],
  "csp.practice.subtitle": ["练习 Square-1 复形奇偶（CSP）。复形公式中的每个 / 代表一次中层转动（slice），上下层转动不计入。", "Practice Square-1 cubeshape parity (CSP). Each / counts as one slice. Top and bottom turns don’t count.", "Square-1 の CSP を練習します。成形手順の / をスライス1回と数え、上下段の回転は数えません。", "練習 Square-1 復形奇偶（CSP）。復形公式入面，每個 / 代表一次中層轉動（slice），上下層轉動唔計。", "Square-1 CSP를 연습하세요. 큐브 셰이프 공식에서 / 하나를 슬래시 1회로 세고, 윗층과 아랫층 회전은 세지 않습니다.", "Entraînez-vous au CSP du Square-1. Chaque / compte pour un slash. Les rotations des faces du haut et du bas ne comptent pas.", "Practica el CSP de Square-1. Cada / cuenta como un corte. No se cuentan los giros de las capas superior e inferior."],
  "csp.practice.bySlices": ["按中层转动次数", "By slice count", "スライス回数", "按中層轉動次數", "슬래시 횟수별", "Par slashs", "Por cortes"],
  "csp.practice.byShape": ["按上下层形态", "By layer shape", "上下段の形", "按上下層形態", "층 모양별", "Par forme", "Por forma"],
  "csp.practice.classification": ["分类方式", "Classification", "分類方法", "分類方式", "분류 방식", "Classement", "Clasificación"],
  "csp.practice.parity": ["奇偶性", "Case parity", "パリティ", "奇偶性", "패리티", "Parité", "Paridad"],
  "csp.practice.parityAll": ["全部", "All", "すべて", "全部", "전체", "Tous", "Todos"],
  "csp.practice.parityOdd": ["奇数", "Odd", "奇数", "奇數", "홀수", "Impairs", "Impares"],
  "csp.practice.parityEven": ["偶数", "Even", "偶数", "偶數", "짝수", "Pairs", "Pares"],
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
  "csp.practice.scrambleError": ["打乱生成失败，请重试。", "Could not generate a scramble. Try again.", "スクランブルを生成できませんでした。もう一度お試しください。", "產生打亂失敗，請再試。", "스크램블을 생성하지 못했습니다. 다시 시도하세요.", "Impossible de générer un mélange. Réessayez.", "No se pudo generar una mezcla. Vuelve a intentarlo."],
  "csp.practice.noSelection": ["请先选择至少一个 case。", "Select at least one case first.", "ケースを1つ以上選択してください。", "請先揀至少一個 case。", "케이스를 하나 이상 선택하세요.", "Sélectionnez au moins un cas.", "Selecciona al menos un caso."],
  "csp.practice.selected": ["已选 {count}/{total} 个 case", "{count}/{total} cases selected", "{total} 件中 {count} 件選択", "已揀 {count}/{total} 個 case", "{total}개 중 {count}개 선택", "{count}/{total} cas sélectionnés", "{count}/{total} casos seleccionados"],
  "csp.practice.caseCount": ["{count} 个 case", "{count} cases", "{count} 件", "{count} 個 case", "{count}개 케이스", "{count} cas", "{count} casos"],
  "csp.practice.caseNameStyle": ["Case 名称风格", "Case name style", "ケース名の表示", "Case 名稱風格", "케이스 이름 표시", "Style du nom du cas", "Estilo del nombre del caso"],
  "csp.practice.caseNameOriginal": ["原ID", "Original ID", "元ID", "原ID", "원본 ID", "ID d’origine", "ID original"],
  "csp.practice.caseNameTranslated": ["译名", "Translated", "翻訳名", "譯名", "번역명", "Nom traduit", "Nombre traducido"],
  "csp.practice.slices": ["中层转动 {count} 次", "{count} slices", "スライス{count}回", "中層轉動 {count} 次", "슬래시 {count}회", "{count} slashs", "{count} cortes"],
  "csp.practice.odd": ["奇", "Odd", "奇数", "奇", "홀수", "Impair", "Impar"],
  "csp.practice.even": ["偶", "Even", "偶数", "偶", "짝수", "Pair", "Par"],
  "csp.practice.left": ["左{shape}", "Left {shape}", "左{shape}", "左{shape}", "왼쪽 {shape}", "{shape} gauche", "{shape} izquierdo"],
  "csp.practice.right": ["右{shape}", "Right {shape}", "右{shape}", "右{shape}", "오른쪽 {shape}", "{shape} droit", "{shape} derecho"],
  "csp.practice.shape.pairedEdges": ["对", "Paired Edges", "エッジペア", "對", "엣지 쌍", "Paire d’arêtes", "Par de aristas"],
  "csp.practice.shape.perpendicularEdges": ["L", "Perpendicular Edges", "垂直なエッジ", "L", "수직 엣지", "Arêtes perpendiculaires", "Aristas perpendiculares"],
  "csp.practice.shape.parallelEdges": ["I", "Parallel Edges", "平行なエッジ", "I", "평행 엣지", "Arêtes parallèles", "Aristas paralelas"],
  "csp.practice.scramble": ["打乱", "Scramble", "スクランブル", "打亂", "스크램블", "Mélange", "Mezcla"],
  "csp.practice.spaceHint": ["按空格抽取新题", "Press Space for a new case", "スペースキーで次の問題", "撳空白鍵抽新題", "스페이스바를 눌러 새 문제", "Appuyez sur Espace pour un nouveau cas", "Pulsa Espacio para un caso nuevo"],
  "csp.practice.searchShapes": ["搜索形态译名或原ID", "Search by shape name or ID", "形の名前または元IDで検索", "搜尋形態譯名或原ID", "모양 이름 또는 ID 검색", "Rechercher une forme ou un ID", "Buscar por forma o ID"],
  "csp.practice.noMatches": ["没有匹配的 case。", "No matching cases.", "一致するケースがありません。", "搵唔到相符嘅 case。", "일치하는 케이스가 없습니다.", "Aucun cas correspondant.", "No hay casos coincidentes."],
  "csp.practice.localOnly": ["云端只同步选题和计时设置。成绩、打乱和熟练度仅保存在本机。", "Only case selection and timer settings sync. Times, scrambles and proficiency stay on this device.", "同期するのはケース選択とタイマー設定のみです。記録、スクランブル、習熟度はこの端末だけに保存されます。", "雲端只同步揀題同計時設定。成績、打亂同熟練度只會儲存喺呢部裝置。", "케이스 선택과 타이머 설정만 동기화합니다. 기록, 스크램블, 숙련도는 이 기기에만 저장됩니다.", "Seuls la sélection des cas et les réglages du chronomètre sont synchronisés. Temps, mélanges et niveaux de maîtrise restent sur cet appareil.", "Solo se sincronizan la selección de casos y los ajustes del cronómetro. Los tiempos, las mezclas y el nivel de dominio se guardan en este dispositivo."],
  "csp.practice.repeatLast": ["重练上一题", "Repeat last solve", "前のケースを再練習", "再練上一題", "이전 케이스 다시 연습", "Refaire le cas précédent", "Repetir el caso anterior"],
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
