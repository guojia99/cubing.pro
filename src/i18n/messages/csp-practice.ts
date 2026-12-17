import type { Locale } from "../locales";

// Columns: zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es.
const messages = {
  "csp.practice.title": ["CSP 练习器", "CSP Trainer", "CSP トレーナー", "CSP 練習器", "CSP 연습 도구", "Entraînement CSP", "Entrenador CSP"],
  "csp.practice.bySlices": ["按中层转动次数", "By slice count", "スライス回数", "按中層轉動次數", "슬래시 횟수별", "Par slashs", "Por cortes"],
  "csp.practice.byShape": ["按上下层形态", "By layer shape", "上下段の形", "按上下層形態", "층 모양별", "Par forme", "Por forma"],
  "csp.practice.layerFilter": ["上层或下层包含任一形态（可多选）", "Either layer matches any selected shape", "上下どちらかの段に含む形（複数選択可）", "上層或下層有其中一種形態（可多選）", "위아래 층 중 하나에 포함할 모양 (복수 선택)", "Une des formes choisies sur l’une des deux faces", "Cualquiera de estas formas en una de las dos capas"],
  "csp.practice.expandLayers": ["展开全部", "Show all", "すべて表示", "展開全部", "모두 보기", "Tout afficher", "Mostrar todas"],
  "csp.practice.collapseLayers": ["收起", "Show less", "折りたたむ", "收起", "접기", "Réduire", "Mostrar menos"],
  "csp.practice.selectAllLayers": ["全选形态", "Select all shapes", "すべての形を選択", "全選形態", "모든 모양 선택", "Sélectionner toutes les formes", "Seleccionar todas las formas"],
  "csp.practice.clearLayers": ["取消形态筛选", "Clear shapes", "形の絞り込みを解除", "取消形態篩選", "모양 필터 해제", "Effacer les formes", "Quitar filtro de formas"],
  "csp.practice.classification": ["分类方式", "Classification", "分類方法", "分類方式", "분류 방식", "Classement", "Clasificación"],
  "csp.practice.parity": ["奇偶性", "Case parity", "パリティ", "奇偶性", "패리티", "Parité", "Paridad"],
  "csp.practice.parityAll": ["全部", "All", "すべて", "全部", "전체", "Tous", "Todos"],
  "csp.practice.parityOdd": ["奇数", "Odd", "奇数", "奇數", "홀수", "Impairs", "Impares"],
  "csp.practice.parityEven": ["偶数", "Even", "偶数", "偶數", "짝수", "Pairs", "Pares"],
  "csp.practice.selectAll": ["全选", "Select all", "すべて選択", "全選", "전체 선택", "Tout sélectionner", "Seleccionar todo"],
  "csp.practice.selectNone": ["全不选", "Select none", "すべて解除", "全部取消", "전체 해제", "Tout désélectionner", "No seleccionar ninguno"],
  "csp.practice.invertSelection": ["反选", "Invert selection", "選択を反転", "反選", "선택 반전", "Inverser la sélection", "Invertir selección"],
  "csp.practice.viewFormula": ["查看公式", "View formula", "手順を見る", "查看公式", "공식 보기", "Voir la formule", "Ver fórmula"],
  "csp.practice.goToFormula": ["跳转到对应公式", "Open matching formula", "該当手順を開く", "跳轉到對應公式", "해당 공식 열기", "Ouvrir la formule correspondante", "Abrir la fórmula correspondiente"],
  "csp.practice.newScramble": ["新打乱", "New scramble", "新しいスクランブル", "新打亂", "새 스크램블", "Nouveau mélange", "Nueva mezcla"],
  "csp.practice.repeatCase": ["重做本题", "Repeat case", "同じケース", "重做本題", "같은 케이스", "Répéter le cas", "Repetir caso"],
  "csp.practice.inspect": ["查看打乱", "Inspect", "スクランブルを見る", "查看打亂", "스크램블 보기", "Inspecter", "Inspeccionar"],
  "csp.practice.inspectTitle": ["打乱图示", "Scramble inspection", "スクランブルの確認", "打亂圖示", "스크램블 확인", "Inspection du mélange", "Vista de la mezcla"],
  "csp.practice.chooseCases": ["选择要练习的 case", "Choose cases to practice", "練習するケースを選択", "揀選要練習嘅 case", "연습할 케이스 선택", "Choisissez les cas à pratiquer", "Elige los casos que quieres practicar"],
  "csp.practice.openSelection": ["选题设置", "Case selection", "ケース選択", "揀題設定", "케이스 선택", "Choix des cas", "Selección de casos"],
  "csp.practice.done": ["完成", "Done", "完了", "完成", "완료", "Terminé", "Listo"],
  "csp.practice.loading": ["正在加载 CSP case…", "Loading CSP cases…", "CSP ケースを読み込み中…", "載入緊 CSP case…", "CSP 케이스 불러오는 중…", "Chargement des cas CSP…", "Cargando casos de CSP…"],
  "csp.practice.loadError": ["CSP case 加载失败，请刷新页面重试。", "Could not load CSP cases. Refresh the page to try again.", "CSP ケースを読み込めませんでした。ページを再読み込みしてください。", "載入唔到 CSP case，請重新整理頁面再試。", "CSP 케이스를 불러오지 못했습니다. 페이지를 새로고침해 주세요.", "Impossible de charger les cas CSP. Actualisez la page pour réessayer.", "No se pudieron cargar los casos de CSP. Actualiza la página para volver a intentarlo."],
  "csp.practice.scrambleError": ["打乱生成失败，请重试。", "Could not generate a scramble. Try again.", "スクランブルを生成できませんでした。もう一度お試しください。", "產生打亂失敗，請再試。", "스크램블을 생성하지 못했습니다. 다시 시도하세요.", "Impossible de générer un mélange. Réessayez.", "No se pudo generar una mezcla. Vuelve a intentarlo."],
  "csp.practice.noSelection": ["请先选择至少一个 case。", "Select at least one case first.", "ケースを1つ以上選択してください。", "請先揀至少一個 case。", "케이스를 하나 이상 선택하세요.", "Sélectionnez au moins un cas.", "Selecciona al menos un caso."],
  "csp.practice.selected": ["已选 {count}/{total} 个 case", "{count}/{total} cases selected", "{total} 件中 {count} 件選択", "已揀 {count}/{total} 個 case", "{total}개 중 {count}개 선택", "{count}/{total} cas sélectionnés", "{count}/{total} casos seleccionados"],
  "csp.practice.caseCount": ["{count} 个 case", "{count} cases", "{count} 件", "{count} 個 case", "{count}개 케이스", "{count} cas", "{count} casos"],
  "csp.practice.proficiencyStats": ["熟练度统计", "Proficiency stats", "習熟度の統計", "熟練度統計", "숙련도 통계", "Statistiques de maîtrise", "Estadísticas de dominio"],
  "csp.practice.allCases": ["全部 case", "All cases", "全ケース", "全部 case", "전체 케이스", "Tous les cas", "Todos los casos"],
  "csp.practice.selectedCases": ["当前练习", "Selected cases", "選択中のケース", "目前練習", "선택한 케이스", "Cas sélectionnés", "Casos seleccionados"],
  "csp.practice.rated": ["已标记 {count}/{total}", "{count}/{total} rated", "評価済み {count}/{total}", "已標記 {count}/{total}", "평가 완료 {count}/{total}", "Cas évalués {count}/{total}", "Casos evaluados {count}/{total}"],
  "csp.practice.unrated": ["未标记", "Unrated", "未評価", "未標記", "미평가", "Non évalué", "Sin evaluar"],
  "csp.practice.total": ["合计", "Total", "合計", "合計", "합계", "Total", "Total"],
  "csp.practice.share": ["占比", "Share", "割合", "佔比", "비율", "Part", "Proporción"],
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
  "csp.practice.touchHint": ["点击「新打乱」开始", "Tap New Scramble to start", "「新しいスクランブル」をタップして開始", "點擊「新打亂」開始", "새 스크램블을 눌러 시작", "Touchez Nouveau mélange pour commencer", "Toca Nuevo scramble para empezar"],
  "csp.practice.caseNameCustom": ["自定义", "Custom", "カスタム", "自訂", "사용자 지정", "Perso", "Propio"],
  "csp.practice.editNames": ["自定义形态名称", "Edit shape names", "形の名前を編集", "自訂形態名稱", "모양 이름 편집", "Modifier les noms des formes", "Editar nombres de formas"],
  "csp.practice.customHint": ["同一种形态在上下层共用一个名称。留空时显示当前语言的译名。", "Name each shape once for both layers. Leave a field blank to use the name in the current language.", "上下段で同じ形には同じ名前を使います。空欄にすると、現在の言語の名前が表示されます。", "同一種形態喺上下層共用一個名。留空就會顯示目前語言嘅譯名。", "같은 모양은 위아래 층에서 같은 이름을 사용합니다. 비워 두면 현재 언어로 표시됩니다.", "Chaque forme porte le même nom en haut et en bas. Laissez le champ vide pour utiliser la traduction dans la langue actuelle.", "Cada forma tiene el mismo nombre en ambas capas. Deja el campo vacío para usar el nombre en el idioma actual."],
  "csp.practice.searchShapes": ["搜索原ID、译名或自定义名称", "Search by ID, translation or custom name", "元ID・翻訳名・カスタム名で検索", "搜尋原ID、譯名或自訂名稱", "ID, 번역명 또는 사용자 지정 이름 검색", "Chercher par ID, traduction ou nom perso", "Buscar por ID, traducción o nombre propio"],
  "csp.practice.noMatches": ["没有匹配的 case。", "No matching cases.", "一致するケースがありません。", "搵唔到相符嘅 case。", "일치하는 케이스가 없습니다.", "Aucun cas correspondant.", "No hay casos coincidentes."],
  "csp.practice.localOnly": ["成绩、打乱和熟练度仅保存在本机。", "Times, scrambles and proficiency stay on this device.", "記録、スクランブル、習熟度はこの端末だけに保存されます。", "成績、打亂同熟練度只會儲存喺呢部裝置。", "기록, 스크램블, 숙련도는 이 기기에만 저장됩니다.", "Les temps, mélanges et niveaux de maîtrise restent sur cet appareil.", "Los tiempos, las mezclas y el nivel de dominio se guardan en este dispositivo."],
  "csp.practice.cloudHint": ["登录后进入练习器会自动读取云端的选题、自定义名称和计时设置。修改后可手动上传。", "When signed in, opening the trainer loads your cases, custom names and timer settings from the cloud. Upload changes manually.", "ログイン中は練習画面を開くとケース選択、カスタム名、タイマー設定をクラウドから読み込みます。変更後は手動でアップロードできます。", "登入後開啟練習器會自動讀取雲端嘅揀題、自訂名稱同計時設定。修改後可以手動上傳。", "로그인한 상태로 연습 도구를 열면 클라우드에서 케이스 선택, 사용자 지정 이름, 타이머 설정을 불러옵니다. 변경 사항은 직접 업로드하세요.", "Une fois connecté, vous retrouvez vos cas, vos noms personnalisés et vos réglages du chronomètre à l’ouverture. Envoyez vos modifications manuellement.", "Si has iniciado sesión, al abrir el entrenador se cargan tus casos, nombres personalizados y ajustes del cronómetro desde la nube. Sube los cambios manualmente."],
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
