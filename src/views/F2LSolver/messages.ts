import { SUPPORTED_LOCALES, type Locale } from "@/i18n/locales";

// Same column order as site-content: zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es.
const messages = {
  scramble: ["打乱与十字步骤", "Scramble + cross moves", "スクランブルとクロス手順", "打亂同十字步驟", "스크램블과 크로스 수순", "Mélange et croix", "Mezcla y cruz"],
  facelets: ["贴纸编辑", "Sticker editor", "ステッカー編集", "貼紙編輯", "스티커 편집", "Éditeur de stickers", "Editar pegatinas"],
  input: ["当前状态", "Current state", "現在の状態", "目前狀態", "현재 상태", "État actuel", "Estado actual"],
  cube: ["3D 魔方", "3D cube", "3D キューブ", "3D 魔方", "3D 큐브", "Cube 3D", "Cubo 3D"],
  drag: ["拖动旋转", "Drag to rotate", "ドラッグで回転", "拖動旋轉", "드래그로 회전", "Glisser pour tourner", "Arrastra para girar"],
  colors: ["贴纸颜色", "Sticker color", "ステッカーの色", "貼紙顏色", "스티커 색", "Couleur du sticker", "Color de pegatina"],
  reset: ["重置", "Reset", "リセット", "重設", "초기화", "Réinitialiser", "Restablecer"],
  examples: ["示例", "Examples", "例", "例子", "예시", "Exemples", "Ejemplos"],
  categories: ["公式库", "Formula sets", "手順集", "公式庫", "공식 모음", "Méthodes", "Métodos"],
  limit: ["最多路线", "Route limit", "解の上限", "最多路線", "최대 해법 수", "Limite de solutions", "Límite de soluciones"],
  timeout: ["搜索时限", "Time limit", "制限時間", "搜尋時限", "제한 시간", "Durée limite", "Tiempo límite"],
  seconds: ["秒", "s", "秒", "秒", "초", "s", "s"],
  solve: ["开始求解", "Solve", "探索", "開始求解", "해법 찾기", "Résoudre", "Resolver"],
  cancel: ["取消搜索", "Cancel", "キャンセル", "取消搜尋", "취소", "Annuler", "Cancelar"],
  loading: ["正在载入公式", "Loading formulas", "手順を読込中", "載入公式中", "공식 불러오는 중", "Chargement des formules", "Cargando fórmulas"],
  searching: ["正在搜索", "Searching", "探索中", "搜尋中", "검색 중", "Recherche", "Buscando"],
  noCategory: ["请至少选择一个公式库。", "Select at least one formula set.", "手順集を選択してください。", "請至少揀一個公式庫。", "공식 모음을 선택하세요.", "Sélectionnez une méthode.", "Selecciona un método."],
  invalidAlg: ["公式无效，请检查转动符号或长度。", "Invalid algorithm. Check notation and length.", "手順の記号と長さを確認してください。", "公式無效，請檢查符號同長度。", "공식 기호와 길이를 확인하세요.", "Vérifiez la notation et la longueur de la formule.", "Revisa la notación y la longitud del algoritmo."],
  invalidCube: ["贴纸状态不合法。请按 URFDLB 顺序检查 54 张贴纸及角棱方向。", "Invalid cube. Check all 54 URFDLB stickers and piece orientations.", "URFDLB 順の 54 枚の色とピースの向きを確認してください。", "狀態無效，請檢查 URFDLB 順序嘅 54 張貼紙同角棱方向。", "URFDLB 순서의 스티커 54개와 조각 방향을 확인하세요.", "Vérifiez les 54 stickers URFDLB et l’orientation des pièces.", "Comprueba las 54 pegatinas URFDLB y la orientación de las piezas."],
  data: ["公式库加载失败，请重试。", "Could not load formulas. Retry.", "手順集の読込に失敗しました。再試行してください。", "公式庫載入失敗，請重試。", "공식 로드 실패. 다시 시도하세요.", "Chargement impossible. Réessayez.", "No se pudieron cargar las fórmulas. Inténtalo de nuevo."],
  solver: ["搜索或回放验证失败，请重试。", "Search or replay failed. Retry.", "探索または検証に失敗しました。", "搜尋或回放驗證失敗，請重試。", "검색 또는 검증 실패. 다시 시도하세요.", "Échec de la recherche ou de la vérification.", "Falló la búsqueda o la verificación."],
  noCross: ["未找到完整十字，请补上十字步骤或检查贴纸。", "No completed cross. Check your cross moves or stickers.", "クロスが未完成です。手順や色を確認してください。", "未有完整十字，請檢查步驟或貼紙。", "완성된 크로스가 없습니다. 수순이나 스티커를 확인하세요.", "Aucune croix complète. Vérifiez les mouvements ou les stickers.", "No hay una cruz completa. Revisa los giros o las pegatinas."],
  noSolution: ["未找到完整路线，请尝试启用更多公式库。", "No complete route found. Try more formula sets.", "解がありません。手順集を追加してください。", "搵唔到完整路線，請試吓揀多啲公式庫。", "해법이 없습니다. 공식 모음을 추가하세요.", "Aucune solution. Essayez d’autres méthodes.", "Sin solución. Prueba más métodos."],
  solved: ["F2L 已完成", "F2L complete", "F2L 完成", "F2L 已完成", "F2L 완료", "F2L terminé", "F2L completo"],
  lastSlot: ["最后一槽", "Last slot", "最後のスロット", "最後一槽", "마지막 슬롯", "Dernière paire", "Último par"],
  timedOut: ["搜索超时，仅列出已验证的路线。", "Time limit reached. Only verified results are shown.", "時間切れです。検証済みの解のみ表示します。", "搜尋逾時，只顯示已驗證路線。", "시간이 초과되어 검증된 해법만 표시됩니다.", "Délai atteint. Seules les solutions vérifiées sont affichées.", "Tiempo agotado. Solo se muestran soluciones verificadas."],
  skipped: ["跳过公式", "Skipped formulas", "未処理の手順", "略過公式", "건너뛴 공식", "Formules ignorées", "Fórmulas omitidas"],
  routes: ["求解路线", "Solutions", "解一覧", "求解路線", "해법", "Solutions", "Soluciones"],
  pseudoSlot: ["伪槽", "Pseudo-slot", "疑似スロット", "偽槽", "유사 슬롯", "Pseudo-slot", "Pseudo-slot"],
  edgeOrientation: ["棱朝向", "Edge orientation", "エッジ向き", "棱方向", "엣지 방향", "Orientation des arêtes", "Orientación de aristas"],
  all: ["全部方向", "All directions", "すべての向き", "全部方向", "모든 방향", "Toutes les orientations", "Todas las orientaciones"],
  bottom: ["底", "Bottom", "下面", "底", "바닥", "Bas", "Abajo"],
  front: ["前", "Front", "正面", "前", "앞", "Avant", "Frente"],
  moves: ["步", "moves", "手", "步", "수", "mouvements", "giros"],
  grip: ["顺手度", "Smoothness", "回しやすさ", "順手度", "편의성", "Fluidité", "Fluidez"],
  scale: ["参考二阶手法评分，宽转和中层转为估算。", "2×2 scoring scale with estimates for wide and slice turns.", "2×2 基準。ワイド・スライスは推定値。", "參考二階評分，寬轉同中層轉係估算。", "2×2 기준. 와이드와 슬라이스는 추정치.", "Échelle 2×2, estimation pour les rotations larges et de tranche.", "Escala de 2×2, con estimaciones para giros anchos y de capa media."],
  byMoves: ["步数优先", "Fewest moves", "手数順", "步數優先", "최소 회전 수", "Moins de mouvements", "Menos giros"],
  byGrip: ["顺手度优先", "Smoothest first", "回しやすさ順", "順手度優先", "편의성순", "Plus fluide", "Mayor fluidez"],
  alignment: ["起手转体", "Initial rotation", "持ち替え", "起手轉體", "시작 회전", "Rotation initiale", "Rotación inicial"],
  setup: ["含取出步骤", "Includes extraction", "取り出しを含む", "包含取出步驟", "꺼내기 포함", "Extraction incluse", "Incluye extracción"],
  source: ["公式来源", "Source formula", "元の手順", "公式來源", "원래 공식", "Formule source", "Fórmula original"],
  replay: ["逐步回放", "Replay", "再生", "逐步重播", "다시 보기", "Rejouer", "Reproducir"],
  previous: ["上一步", "Previous", "前へ", "上一步", "이전", "Précédent", "Anterior"],
  next: ["下一步", "Next", "次へ", "下一步", "다음", "Suivant", "Siguiente"],
  previousFormula: ["回到公式起点", "Go to start of algorithm", "手順の先頭へ", "返到公式起點", "공식 시작으로", "Début de la formule", "Inicio del algoritmo"],
  nextFormula: ["跳到公式终点", "Go to end of algorithm", "手順の最後へ", "跳到公式終點", "공식 끝으로", "Fin de la formule", "Fin del algoritmo"],
  copy: ["复制完整路线", "Copy full route", "解をコピー", "複製完整路線", "해법 복사", "Copier la solution", "Copiar solución"],
  copied: ["已复制", "Copied", "コピー済み", "已複製", "복사됨", "Copié", "Copiado"],
} as const satisfies Record<string, readonly [string, string, string, string, string, string, string]>;

export type Copy = Record<keyof typeof messages, string>;
export function getF2LCopy(locale: Locale): Copy {
  const index = SUPPORTED_LOCALES.findIndex((item) => item.key === locale);
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, v[index]])) as Copy;
}
