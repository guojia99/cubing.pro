import { SUPPORTED_LOCALES, type Locale } from "../locales";

type Translations = readonly [string, string, string, string, string, string, string];

// zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es
const messages = {
  "serverMonitor.description": ["查看本机负载、磁盘和数据库占用趋势", "View server load, disk usage and database trends", "サーバーの負荷、ディスク使用量、データベースの推移を確認", "睇本機負載、磁碟同資料庫用量走勢", "서버 부하, 디스크 및 데이터베이스 사용량 추이 보기", "Suivre la charge du serveur et l’utilisation des disques et des bases de données", "Consulta las tendencias de carga, disco y bases de datos del servidor"],
  "serverMonitor.current": ["实时概况", "Current metrics", "リアルタイム指標", "即時概況", "실시간 지표", "Mesures actuelles", "Métricas actuales"],
  "serverMonitor.history": ["历史趋势", "History", "履歴", "歷史走勢", "기록", "Historique", "Historial"],
  "serverMonitor.updated": ["{host} · 采集于 {time}", "{host} · Sampled at {time}", "{host} · 取得時刻 {time}", "{host} · 喺 {time} 採集", "{host} · {time}에 수집", "{host} · Mesure à {time}", "{host} · Medición a las {time}"],
  "serverMonitor.refresh": ["刷新", "Refresh", "更新", "重新整理", "새로고침", "Actualiser", "Actualizar"],
  "serverMonitor.loading": ["正在加载监控数据…", "Loading monitoring data…", "監視データを読み込み中…", "載入緊監察數據…", "모니터링 데이터 로딩 중…", "Chargement des données de suivi…", "Cargando datos de monitorización…"],
  "serverMonitor.currentError": ["实时数据加载失败", "Could not load current metrics", "リアルタイム指標を取得できませんでした", "載入即時數據失敗", "실시간 지표를 불러오지 못했습니다", "Impossible de charger les mesures actuelles", "No se pudieron cargar las métricas actuales"],
  "serverMonitor.historyError": ["历史数据加载失败", "Could not load history", "履歴を取得できませんでした", "載入歷史數據失敗", "기록을 불러오지 못했습니다", "Impossible de charger l’historique", "No se pudo cargar el historial"],
  "serverMonitor.historyEmpty": ["这个时间范围内还没有监控记录", "No samples in this time range yet", "この時間範囲にはまだ記録がありません", "呢段時間仲未有監察記錄", "이 시간 범위에 아직 기록이 없습니다", "Aucune mesure sur cette période", "Aún no hay registros en este periodo"],
  "serverMonitor.historyCadence": ["每 5 分钟采集一次，保留 14 天", "Sampled every 5 minutes and kept for 14 days", "5 分ごとに取得し、14 日間保存", "每 5 分鐘採集一次，保留 14 日", "5분마다 수집하고 14일 동안 보관", "Mesures toutes les 5 minutes, conservées 14 jours", "Mediciones cada 5 minutos, conservadas durante 14 días"],
  "serverMonitor.range": ["历史时间范围", "History time range", "履歴の期間", "歷史時間範圍", "기록 기간", "Période de l’historique", "Periodo del historial"],
  "serverMonitor.range.1h": ["1 小时", "1 hour", "1 時間", "1 小時", "1시간", "1 heure", "1 hora"],
  "serverMonitor.range.6h": ["6 小时", "6 hours", "6 時間", "6 小時", "6시간", "6 heures", "6 horas"],
  "serverMonitor.range.24h": ["24 小时", "24 hours", "24 時間", "24 小時", "24시간", "24 heures", "24 horas"],
  "serverMonitor.range.7d": ["7 天", "7 days", "7 日", "7 日", "7일", "7 jours", "7 días"],
  "serverMonitor.range.14d": ["14 天", "14 days", "14 日", "14 日", "14일", "14 jours", "14 días"],
  "serverMonitor.cpu": ["CPU 使用率", "CPU usage", "CPU 使用率", "CPU 使用率", "CPU 사용률", "Utilisation CPU", "Uso de CPU"],
  "serverMonitor.cores": ["逻辑核心数", "Logical cores", "論理コア数", "邏輯核心數", "논리 코어 수", "Cœurs logiques", "Núcleos lógicos"],
  "serverMonitor.memory": ["内存", "Memory", "メモリ", "記憶體", "메모리", "Mémoire", "Memoria"],
  "serverMonitor.load": ["系统负载", "System load", "システム負荷", "系統負載", "시스템 부하", "Charge système", "Carga del sistema"],
  "serverMonitor.loadPeriod": ["{minutes} 分钟", "{minutes} min", "{minutes} 分", "{minutes} 分鐘", "{minutes}분", "{minutes} min", "{minutes} min"],
  "serverMonitor.uptime": ["主机运行时长", "Host uptime", "ホスト稼働時間", "主機運行時間", "호스트 가동 시간", "Durée de fonctionnement", "Tiempo activo del servidor"],
  "serverMonitor.heap": ["Go 堆内存", "Go heap", "Go ヒープ", "Go 堆記憶體", "Go 힙", "Tas Go", "Memoria de montículo de Go"],
  "serverMonitor.goroutines": ["Goroutine 数", "Goroutines", "ゴルーチン数", "Goroutine 數", "고루틴 수", "Goroutines", "Goroutines"],
  "serverMonitor.storage": ["存储", "Storage", "ストレージ", "儲存空間", "저장 공간", "Stockage", "Almacenamiento"],
  "serverMonitor.disk": ["本地磁盘", "Local disks", "ローカルディスク", "本機磁碟", "로컬 디스크", "Disques locaux", "Discos locales"],
  "serverMonitor.mount": ["挂载点", "Mount point", "マウントポイント", "掛載點", "마운트 지점", "Point de montage", "Punto de montaje"],
  "serverMonitor.used": ["已用", "Used", "使用済み", "已用", "사용량", "Utilisé", "Usado"],
  "serverMonitor.available": ["可用", "Available", "空き", "可用", "사용 가능", "Disponible", "Disponible"],
  "serverMonitor.total": ["总容量", "Total capacity", "総容量", "總容量", "총 용량", "Capacité totale", "Capacidad total"],
  "serverMonitor.utilization": ["使用率", "Utilization", "使用率", "使用率", "사용률", "Utilisation", "Utilización"],
  "serverMonitor.databases": ["MySQL 数据库", "MySQL databases", "MySQL データベース", "MySQL 資料庫", "MySQL 데이터베이스", "Bases de données MySQL", "Bases de datos MySQL"],
  "serverMonitor.businessDb": ["业务库", "Application DB", "アプリケーション DB", "業務資料庫", "서비스 DB", "Base de l’application", "Base de la aplicación"],
  "serverMonitor.wcaDb": ["WCA 数据库", "WCA DB", "WCA データベース", "WCA 資料庫", "WCA 데이터베이스", "Base WCA", "Base de WCA"],
  "serverMonitor.dbSize": ["占用估算", "Estimated size", "推定サイズ", "估算用量", "예상 크기", "Taille estimée", "Tamaño estimado"],
  "serverMonitor.dbConnections": ["连接池（使用中 / 已打开）", "Pool (in use / open)", "接続プール（使用中 / オープン）", "連線池（使用中 / 已開啟）", "연결 풀 (사용 중 / 열림)", "Pool (utilisées / ouvertes)", "Pool (en uso / abiertas)"],
  "serverMonitor.chart.resources": ["CPU 与内存", "CPU and memory", "CPU とメモリ", "CPU 同記憶體", "CPU와 메모리", "CPU et mémoire", "CPU y memoria"],
  "serverMonitor.unavailable": ["暂无数据", "Unavailable", "取得できません", "暫時冇數據", "사용할 수 없음", "Indisponible", "No disponible"],
} as const satisfies Record<string, Translations>;

export type ServerMonitorMessageKey = keyof typeof messages;

export function serverMonitorCatalog(locale: Locale): Record<ServerMonitorMessageKey, string> {
  const index = SUPPORTED_LOCALES.findIndex(({ key }) => key === locale);
  return Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[index]])) as Record<ServerMonitorMessageKey, string>;
}
