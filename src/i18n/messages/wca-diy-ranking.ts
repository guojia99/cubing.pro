import { SUPPORTED_LOCALES, type Locale } from "../locales";

// Column order matches SUPPORTED_LOCALES.
const messages = {
  "wca.diyRanking.board": ["榜单", "Ranking board", "ランキング", "榜單", "순위표", "Classement", "Clasificación"],
  "wca.diyRanking.searchBoards": ["搜索榜单名称或标识", "Search by board name or key", "ランキング名またはキーで検索", "搜尋榜單名稱或識別碼", "순위표 이름 또는 키 검색", "Rechercher par nom ou identifiant", "Buscar por nombre o clave"],
  "wca.diyRanking.noBoards": ["暂无 DIY 榜单", "No DIY rankings yet", "DIY ランキングはまだありません", "暫時冇 DIY 榜單", "아직 DIY 순위가 없습니다", "Aucun classement DIY pour le moment", "Aún no hay clasificaciones DIY"],
  "wca.diyRanking.loadError": ["榜单加载失败，请重试", "Could not load the rankings. Try again.", "ランキングを読み込めませんでした。再試行してください。", "榜單載入失敗，請重試", "순위를 불러오지 못했습니다. 다시 시도하세요.", "Impossible de charger le classement. Réessayez.", "No se pudo cargar la clasificación. Inténtalo de nuevo."],
  "wca.diyRanking.retry": ["重新加载", "Reload", "再読み込み", "重新載入", "다시 불러오기", "Recharger", "Volver a cargar"],
  "wca.diyRanking.kinch": ["KinCh 排名", "KinCh rankings", "KinCh ランキング", "KinCh 排名", "KinCh 순위", "Classement KinCh", "Clasificación KinCh"],
  "wca.diyRanking.best": ["最佳成绩排名", "Personal best rankings", "自己ベストランキング", "最佳成績排名", "개인 최고 기록 순위", "Classement des records personnels", "Clasificación de marcas personales"],
  "wca.diyRanking.results": ["全部成绩排名", "All results", "全記録ランキング", "全部成績排名", "전체 기록 순위", "Tous les résultats", "Todos los resultados"],
  "wca.diyRanking.sor": ["全项目 SoR", "All-events SoR", "全種目 SoR", "全項目 SoR", "전 종목 SoR", "SoR toutes épreuves", "SoR de todas las pruebas"],
  "wca.diyRanking.sorRule": ["所选项目的名次相加，总分越低排名越高。缺少成绩按该项有效成绩人数加一计分。", "Lower rank sums place higher. A missing result scores one place below the number of competitors with a valid result.", "選択した種目の順位の合計が小さいほど上位になります。記録がない場合は有効記録の人数に1を足した順位を使います。", "將所選項目嘅名次加埋，總分越低排名越高。冇成績就用嗰項有效成績人數加一計分。", "선택한 종목의 순위 합계가 낮을수록 상위입니다. 기록이 없으면 유효 기록을 낸 선수 수에 1을 더한 순위를 적용합니다.", "Le plus petit total de places l’emporte. Un résultat manquant vaut le nombre de participants ayant un résultat valide, plus un.", "Una suma menor de puestos da una mejor posición. Un resultado ausente vale el número de participantes con un resultado válido más uno."],
  "wca.diyRanking.firstCompetition": ["首次比赛成绩排名", "First competition rankings", "初出場大会のランキング", "首次比賽成績排名", "첫 대회 기록 순위", "Classement des premières compétitions", "Clasificación de la primera competición"],
  "wca.diyRanking.firstCompetitionRule": [
    "每位选手仅以首次参加该项目时的首轮有效成绩排名。",
    "Each competitor is ranked by their valid first-round result from their first WCA competition in this event.",
    "各選手がこの種目に初めて出場した WCA 大会の第1ラウンドの有効記録で順位を付けます。",
    "每位選手只計首次參加呢個項目嗰場 WCA 比賽嘅首輪有效成績。",
    "각 선수가 이 종목에 처음 참가한 WCA 대회의 첫 라운드 유효 기록으로 순위를 매깁니다.",
    "Le classement retient le résultat valide du premier tour de la première compétition WCA de chaque personne dans cette épreuve.",
    "La clasificación se basa en el resultado válido de la primera ronda de la primera competición WCA de cada participante en esta prueba.",
  ],
  "wca.diyRanking.roster": ["选手名单", "Roster", "選手名簿", "選手名單", "선수 명단", "Liste des participants", "Lista de participantes"],
  "wca.diyRanking.name": ["姓名", "Name", "氏名", "姓名", "이름", "Nom", "Nombre"],
  "wca.diyRanking.both": ["单次和平均", "Single and average", "単発と平均", "單次同平均", "싱글 및 평균", "Simple et moyenne", "Individual y promedio"],
  "wca.diyRanking.deleteConfirm": ["删除榜单「{name}」？", "Delete the ranking board “{name}”?", "ランキング「{name}」を削除しますか？", "刪除榜單「{name}」？", "‘{name}’ 순위표를 삭제할까요?", "Supprimer le classement « {name} » ?", "¿Eliminar la clasificación «{name}»?"],
  "wca.diyRanking.import": ["批量导入", "Import IDs", "ID を一括取り込み", "批量匯入", "ID 일괄 가져오기", "Importer les identifiants", "Importar ID"],
  "wca.diyRanking.importPlaceholder": ["粘贴富文本、表格或名单，自动提取 WCA ID", "Paste rich text, a table, or a roster to extract WCA IDs", "リッチテキストや表、名簿を貼り付けて WCA ID を抽出", "貼上富文本、表格或名單，自動提取 WCA ID", "서식 있는 텍스트, 표 또는 명단을 붙여넣어 WCA ID를 추출하세요", "Collez du texte enrichi, un tableau ou une liste pour extraire les identifiants WCA", "Pega texto enriquecido, una tabla o una lista para extraer los ID de la WCA"],
  "wca.diyRanking.namePending": ["查询中", "Looking up", "照会中", "查詢中", "조회 중", "Recherche en cours", "Buscando"],
  "wca.diyRanking.nameMissing": ["未找到选手", "Competitor not found", "選手が見つかりません", "搵唔到選手", "선수를 찾을 수 없음", "Participant introuvable", "Participante no encontrado"],
} satisfies Record<string, readonly [string, string, string, string, string, string, string]>;

export type WcaDiyRankingMessageKey = keyof typeof messages;

export function wcaDiyRankingCatalog(locale: Locale): Record<WcaDiyRankingMessageKey, string> {
  const column = SUPPORTED_LOCALES.findIndex(({ key }) => key === locale);
  return Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[column]])) as Record<WcaDiyRankingMessageKey, string>;
}
