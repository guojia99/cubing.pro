import type { Locale } from "../locales";

type Translations = readonly [string, string, string, string, string, string, string];

// zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es
const messages = {
  "videoReview.exportStats": ["导出统计 · CSV", "Export stats · CSV", "統計を出力 · CSV", "匯出統計 · CSV", "통계 내보내기 · CSV", "Exporter les statistiques · CSV", "Exportar estadísticas · CSV"],
  "videoReview.downloadCaptions": ["下载字幕 · SRT", "Download captions · SRT", "字幕をダウンロード · SRT", "下載字幕 · SRT", "자막 다운로드 · SRT", "Télécharger les sous-titres · SRT", "Descargar subtítulos · SRT"],
  "videoReview.stepRange": ["{tps} TPS · {count} 步 · {duration}", "{tps} TPS · {count} turns · {duration}", "{tps} TPS · {count} 手 · {duration}", "{tps} TPS · {count} 步 · {duration}", "{tps} TPS · {count}회 회전 · {duration}", "{tps} TPS · {count} mouvements · {duration}", "{tps} TPS · {count} movimientos · {duration}"],
  "videoReview.rateRequirements": [
    "自动识别转动需要原片达到 60 fps（二阶）或 30 fps（三至七阶，含单手和盲拧）。",
    "Turn tracking requires 60 fps for 2×2 or 30 fps for 3×3–7×7, including one-handed and blindfolded solves.",
    "回転の自動認識には、2×2 では 60 fps、3×3～7×7（片手・目隠しを含む）では 30 fps 以上の元動画が必要です。",
    "自動辨識轉動要求原片達到 60 fps（二階）或 30 fps（三至七階，包括單手同盲扭）。",
    "회전 자동 인식에는 2×2는 60 fps 이상, 3×3~7×7(한 손 및 블라인드 포함)은 30 fps 이상의 원본 영상이 필요합니다.",
    "La détection des mouvements nécessite au moins 60 i/s pour le 2×2 ou 30 i/s pour les cubes de 3×3 à 7×7, y compris à une main et à l’aveugle.",
    "La detección de movimientos requiere al menos 60 fps para 2×2 o 30 fps de 3×3 a 7×7, incluidas las resoluciones a una mano y a ciegas.",
  ],
  "videoReview.sourceRate": ["原片平均 {rate} fps", "Source average {rate} fps", "元動画の平均 {rate} fps", "原片平均 {rate} fps", "원본 평균 {rate} fps", "Moyenne de la vidéo source · {rate} i/s", "Media del vídeo original · {rate} fps"],
  "videoReview.unknownRate": ["帧率未知", "Unknown frame rate", "フレームレート不明", "幀率不明", "프레임 속도 알 수 없음", "Fréquence d’images inconnue", "Frecuencia de fotogramas desconocida"],
  "videoReview.readingRate": ["读取帧率中", "Reading frame rate", "フレームレートを取得中", "讀取幀率中", "프레임 속도 확인 중", "Lecture de la fréquence d’images", "Leyendo la frecuencia de fotogramas"],
  "videoReview.trackingMinimum": ["自动转动识别 · 最低 {rate} fps", "Turn tracking · Minimum {rate} fps", "回転の自動認識 · 最低 {rate} fps", "自動辨識轉動 · 最低 {rate} fps", "회전 자동 인식 · 최소 {rate} fps", "Détection des mouvements · {rate} i/s minimum", "Detección de movimientos · Mínimo {rate} fps"],
  "videoReview.unverifiedRate": ["无法核实原帧时间", "Unverified frame timestamps", "元動画のフレーム時刻を確認できません", "無法核實原片嘅每幀時間", "원본 프레임 시간을 확인할 수 없습니다", "Horodatage des images non vérifié", "No se pudieron verificar las marcas de tiempo de los fotogramas"],
  "videoReview.lowRate": ["计时区间帧率不足 · {rate} fps", "Low frame rate during solve · {rate} fps", "計測中のフレームレートが不足 · {rate} fps", "計時期間幀率不足 · {rate} fps", "기록 구간 프레임 속도 부족 · {rate} fps", "Fréquence insuffisante pendant la résolution · {rate} i/s", "Frecuencia insuficiente durante la resolución · {rate} fps"],
  "videoReview.sufficientRate": ["计时区间帧率达标 · {rate} fps", "Solve frame rate meets minimum · {rate} fps", "計測中のフレームレートが基準を満たしています · {rate} fps", "計時期間幀率達標 · {rate} fps", "기록 구간 프레임 속도 충족 · {rate} fps", "Fréquence suffisante pendant la résolution · {rate} i/s", "Frecuencia suficiente durante la resolución · {rate} fps"],
} as const satisfies Record<string, Translations>;

const locales: Locale[] = ["zh-CN", "en-US", "ja", "yue-Hant-HK", "ko", "fr", "es"];
export type VideoReviewMessageKey = keyof typeof messages;
export function videoReviewCatalog(locale: Locale) {
  const index = locales.indexOf(locale);
  return Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[index]])) as Record<VideoReviewMessageKey, string>;
}
