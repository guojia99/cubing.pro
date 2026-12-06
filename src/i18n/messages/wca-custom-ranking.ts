import { SUPPORTED_LOCALES, type Locale } from "../locales";

// Column order matches SUPPORTED_LOCALES.
const messages = {
  "wca.customRanking.description": ["粘贴名单、Markdown 表格或任意文本。页面会识别其中的 WCA ID，并按官方个人最佳成绩排名。", "Paste a roster, a Markdown table, or any text. The tool finds WCA IDs and ranks competitors by their official personal bests.", "名簿や Markdown テーブルなどのテキストを貼り付けると、WCA ID を抽出し、公式の自己ベストで順位を付けます。", "貼上名單、Markdown 表格或其他文字，系統會搵出當中嘅 WCA ID，再按官方個人最佳成績排名。", "명단, Markdown 표 또는 일반 텍스트를 붙여넣으면 WCA ID를 찾아 공식 개인 최고 기록으로 순위를 매깁니다.", "Collez une liste, un tableau Markdown ou du texte libre. L’outil repère les identifiants WCA et classe les compétiteurs selon leurs records personnels officiels.", "Pega una lista, una tabla Markdown o cualquier texto. La herramienta detecta los ID de la WCA y ordena a los competidores por sus mejores marcas oficiales."],
  "wca.customRanking.input": ["选手名单或 WCA ID", "Competitor list or WCA IDs", "選手名簿または WCA ID", "選手名單或 WCA ID", "선수 명단 또는 WCA ID", "Liste de compétiteurs ou identifiants WCA", "Lista de competidores o ID de la WCA"],
  "wca.customRanking.placeholder": ["例如 2011JIAN07、2012LIUY03", "For example, 2011JIAN07, 2012LIUY03", "例 2011JIAN07、2012LIUY03", "例如 2011JIAN07、2012LIUY03", "예 2011JIAN07, 2012LIUY03", "Par exemple, 2011JIAN07, 2012LIUY03", "Por ejemplo, 2011JIAN07, 2012LIUY03"],
  "wca.customRanking.detected": ["已识别 {count} 个 WCA ID", "Found {count} WCA IDs", "WCA ID を {count} 件検出しました", "搵到 {count} 個 WCA ID", "WCA ID {count}개를 찾았습니다", "{count} identifiants WCA trouvés", "Se detectaron {count} ID de la WCA"],
  "wca.customRanking.noIds": ["未识别到 WCA ID。", "No WCA IDs found.", "WCA ID が見つかりませんでした。", "搵唔到 WCA ID。", "WCA ID를 찾을 수 없습니다.", "Aucun identifiant WCA trouvé.", "No se detectaron ID de la WCA."],
  "wca.customRanking.generate": ["生成榜单", "Generate rankings", "ランキングを作成", "生成排行榜", "순위표 만들기", "Générer le classement", "Generar clasificación"],
  "wca.customRanking.progress": ["正在查询 WCA 成绩（{completed}/{total}）", "Fetching WCA results ({completed}/{total})", "WCA の記録を取得中（{completed}/{total}）", "查緊 WCA 成績（{completed}/{total}）", "WCA 기록 조회 중 ({completed}/{total})", "Récupération des résultats WCA ({completed}/{total})", "Consultando resultados de la WCA ({completed}/{total})"],
  "wca.customRanking.results": ["排名结果", "Rankings", "ランキング", "排名結果", "순위표", "Classement", "Clasificación"],
  "wca.customRanking.metric": ["成绩类型", "Result type", "記録の種類", "成績類型", "기록 유형", "Type de résultat", "Tipo de resultado"],
  "wca.customRanking.rankedCount": ["上榜 {ranked}/{total}", "Ranked {ranked}/{total}", "ランク入り {ranked}/{total}", "上榜 {ranked}/{total}", "순위에 포함 {ranked}/{total}", "{ranked}/{total} dans le classement", "{ranked}/{total} en la clasificación"],
  "wca.customRanking.missingIds": ["未找到以下 WCA ID", "WCA IDs not found", "見つからなかった WCA ID", "搵唔到以下 WCA ID", "찾을 수 없는 WCA ID", "Identifiants WCA introuvables", "ID de la WCA no encontrados"],
  "wca.customRanking.failedIds": ["以下 WCA ID 查询失败", "Could not fetch these WCA IDs", "以下の WCA ID の取得に失敗しました", "查唔到以下 WCA ID 嘅成績", "다음 WCA ID 조회 실패", "Impossible de récupérer les résultats de ces identifiants WCA", "No se pudieron consultar estos ID de la WCA"],
  "wca.customRanking.retry": ["重试失败项", "Retry failed lookups", "失敗した取得を再試行", "重試失敗項目", "실패한 조회 다시 시도", "Relancer les requêtes en échec", "Reintentar las consultas fallidas"],
  "wca.customRanking.empty": ["暂无可用于排名的有效成绩。", "No valid results to rank.", "順位を付けられる有効な記録がありません。", "暫時冇有效成績可以排名。", "순위를 매길 유효한 기록이 없습니다.", "Aucun résultat valide à classer.", "No hay resultados válidos para clasificar."],
} satisfies Record<string, readonly [string, string, string, string, string, string, string]>;

export const wcaCustomRankingCatalogs = Object.fromEntries(
  SUPPORTED_LOCALES.map(({ key }, column) => [
    key,
    Object.fromEntries(Object.entries(messages).map(([message, values]) => [message, values[column]])),
  ]),
) as Record<Locale, Record<keyof typeof messages, string>>;
