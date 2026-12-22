import { SUPPORTED_LOCALES, type Locale } from "../locales";

// Columns: zh-CN, en-US, ja, yue-Hant-HK, ko, fr, es.
const messages = {
  "look.intro": ["跟踪角块，预判 EG、TCLL 和 LS 做底后的顶层。", "Track corners through EG, TCLL and LS setups.", "EG・TCLL・LS の手順でコーナーを追います。", "追蹤角塊，預判 EG、TCLL 同 LS 做底後嘅頂層。", "EG, TCLL, LS 밑면 완성 후 윗층 코너를 예측하세요.", "Suivez les coins pendant les préparations EG, TCLL et LS.", "Sigue las esquinas al preparar EG, TCLL y LS."],
  "look.practice": ["预判练习", "Practice", "先読み練習", "預判練習", "예측 연습", "Exercices", "Práctica"],
  "look.study": ["定式表", "Pattern library", "手順一覧", "定式表", "공식 목록", "Fiches de cas", "Tabla de casos"],
  "look.length": ["做底步数", "Base moves", "手数", "做底步數", "밑면 수순", "Coups de base", "Giros de base"],
  "look.mode": ["预判内容", "Predict", "予測対象", "預判內容", "예측 대상", "À prévoir", "Predicción"],
  "look.count": ["跟踪角块", "Corners", "コーナー数", "追蹤角塊", "코너 수", "Coins", "Esquinas"],
  "look.position": ["角块位置", "Corner position", "コーナーの位置", "角塊位置", "코너 위치", "Position du coin", "Posición de la esquina"],
  "look.oll": ["顶色贴纸", "OLL sticker", "上面色のシール", "頂色貼紙", "윗면 스티커", "Autocollant OLL", "Pegatina OLL"],
  "look.side": ["侧色贴纸", "Side sticker", "側面色のシール", "側色貼紙", "옆면 스티커", "Autocollant latéral", "Pegatina lateral"],
  "look.cube": ["3D 魔方", "3D cube", "3D キューブ", "3D 扭計骰", "3D 큐브", "Cube 3D", "Cubo 3D"],
  "look.enlarge": ["放大魔方", "Enlarge cube", "キューブを拡大", "放大扭計骰", "큐브 확대", "Agrandir le cube", "Ampliar cubo"],
  "look.shrink": ["缩小魔方", "Reduce cube size", "キューブを縮小", "縮細扭計骰", "큐브 축소", "Réduire le cube", "Reducir cubo"],
  "look.rotateKeys": ["拖动或按方向键旋转魔方，按 Home 重置视角", "Drag or use the arrow keys to rotate the cube. Press Home to reset the view.", "ドラッグまたは矢印キーで回転し、Home キーで視点を戻します。", "拖動或按方向鍵轉動扭計骰，按 Home 重設視角", "드래그하거나 화살표 키로 큐브를 돌리세요. Home 키로 시점을 초기화합니다.", "Faites glisser le cube ou utilisez les flèches pour le tourner. Appuyez sur Début pour rétablir la vue.", "Arrastra el cubo o usa las flechas para girarlo. Pulsa Inicio para restablecer la vista."],
  "look.play": ["播放做底", "Play moves", "手順を再生", "播放做底", "수순 재생", "Lire les mouvements", "Reproducir giros"],
  "look.pause": ["暂停", "Pause", "一時停止", "暫停", "일시 정지", "Pause", "Pausar"],
  "look.start": ["起手图", "Starting position", "開始状態", "起手圖", "시작 상태", "Départ", "Inicio"],
  "look.predict": ["预判落点", "Your prediction", "予測位置", "預判落點", "예상 위치", "Votre prévision", "Tu predicción"],
  "look.positionHint": ["按编号追踪角块，点击空白 U 面标出做底后的角位。", "Follow each numbered corner. Mark where it lands on the blank U face.", "番号のコーナーを追い、手順後の位置を空白の U 面で選びます。", "跟住編號追蹤角塊，喺空白 U 面揀做底後嘅角位。", "번호가 있는 코너를 따라가 빈 U 면에 최종 위치를 표시하세요.", "Suivez chaque coin numéroté et indiquez sa position finale sur la face U vide.", "Sigue cada esquina numerada y marca dónde queda en la cara U en blanco."],
  "look.stickerHint": ["跟踪带编号的贴纸，点击空白图顶层的对应贴纸位置。", "Follow each numbered sticker and mark its exact place in the top layer.", "番号のシールを追い、最上層のどの面に来るか選びます。", "追蹤有編號嘅貼紙，喺空白圖頂層揀返貼紙位置。", "번호가 있는 스티커가 윗층의 어느 면에 오는지 표시하세요.", "Suivez chaque autocollant numéroté et marquez sa position exacte au dernier étage.", "Sigue cada pegatina numerada y marca su lugar exacto en la capa superior."],
  "look.check": ["核对答案", "Check answer", "答え合わせ", "核對答案", "정답 확인", "Vérifier", "Comprobar"],
  "look.correct": ["正确", "Correct", "正解", "啱", "정답", "Correct", "Correcto"],
  "look.twist": ["朝向有误", "Wrong twist", "向き違い", "朝向錯咗", "방향 오류", "Orientation incorrecte", "Orientación incorrecta"],
  "look.wrong": ["角位有误", "Wrong corner", "位置違い", "角位錯咗", "위치 오류", "Mauvaise position", "Posición incorrecta"],
  "look.actual": ["实际落点", "Final position", "正しい位置", "實際落點", "실제 위치", "Arrivée", "Posición final"],
  "look.replay": ["逐步复盘", "Step through", "手順を確認", "逐步重溫", "단계별 복습", "Pas à pas", "Paso a paso"],
  "look.startStep": ["起手", "Start", "開始", "起手", "시작", "Départ", "Inicio"],
  "look.train": ["练这条定式", "Practice this pattern", "この手順を練習", "練呢條定式", "이 공식 연습", "Travailler ce cas", "Practicar este caso"],
  "look.random": ["返回随机练习", "Back to random", "ランダム練習に戻る", "返回隨機練習", "무작위 연습으로", "Retour au tirage aléatoire", "Volver al modo aleatorio"],
  "look.all": ["全部步数", "All lengths", "全手数", "全部步數", "모든 수순", "Toutes les longueurs", "Todas las longitudes"],
  "look.mirror": ["含镜像", "Include mirrors", "ミラーを含む", "包括鏡像", "좌우 반전 포함", "Inclure les symétries", "Incluir espejos"],
  "look.mirrored": ["镜像", "Mirror", "ミラー", "鏡像", "좌우 반전", "Symétrie", "Espejo"],
  "look.results": ["{count} 条定式", "{count} patterns", "{count} 件の手順", "{count} 條定式", "공식 {count}개", "{count} cas", "{count} casos"],
  "look.studyHint": ["小图标出黄贴的起手位置。切换目标方法可查看同一串动作在不同起手下的落点。", "The thumbnails show yellow stickers at the start. Change the method to see the same moves from a different setup.", "小図は開始時の黄色の位置です。目標を切り替えると同じ手順を別の配置で確認できます。", "小圖標出黃貼嘅起手位置。轉換目標方法可以睇同一串動作喺唔同起手下嘅落點。", "작은 그림은 시작할 때 노란 스티커의 위치입니다. 방법을 바꾸면 같은 수순을 다른 시작 상태로 볼 수 있습니다.", "Les vignettes indiquent les stickers jaunes au départ. Changez de méthode pour voir les mêmes gestes depuis un autre départ.", "Las miniaturas muestran las pegatinas amarillas al inicio. Cambia de método para ver los mismos giros desde otra posición."],
  "look.group.insert": ["基础插入", "Basic inserts", "基本の挿入", "基礎插入", "기본 삽입", "Insertions de base", "Inserciones básicas"],
  "look.group.variation": ["插入变式", "Variations", "挿入の応用", "插入變式", "삽입 변형", "Variantes", "Variantes"],
  "look.group.slot": ["棒与末槽", "Bars and last slot", "バーと最終スロット", "棒同末槽", "바와 마지막 슬롯", "Barres et dernier slot", "Barras y último hueco"],
  "look.group.dd": ["DD", "DD", "DD", "DD", "DD", "DD", "DD"],
  "look.group.ud1": ["UD · 1 步 D", "UD · 1-move D", "UD · D 1手", "UD · 1 步 D", "UD · D 1수", "UD · D en 1 coup", "UD · D en 1 giro"],
  "look.group.ud3": ["UD · 3 步 D", "UD · 3-move D", "UD · D 3手", "UD · 3 步 D", "UD · D 3수", "UD · D en 3 coups", "UD · D en 3 giros"],
  "look.group.uu2": ["UU · 2 张朝上", "UU · 2 up", "UU · 上向き2枚", "UU · 2 張向上", "UU · 위로 2개", "UU · 2 vers le haut", "UU · 2 arriba"],
  "look.group.uu1": ["UU · 1 张朝上", "UU · 1 up", "UU · 上向き1枚", "UU · 1 張向上", "UU · 위로 1개", "UU · 1 vers le haut", "UU · 1 arriba"],
  "look.group.uu0": ["UU · 0 张朝上", "UU · 0 up", "UU · 上向き0枚", "UU · 0 張向上", "UU · 위로 0개", "UU · 0 vers le haut", "UU · 0 arriba"],
  "look.group.twisted": ["(T)CLL", "(T)CLL", "(T)CLL", "(T)CLL", "(T)CLL", "(T)CLL", "(T)CLL"],
  "look.group.diagonalUD": ["棋盘 UD", "Diagonal UD", "対角 UD", "棋盤 UD", "대각 UD", "Diagonale UD", "Diagonal UD"],
  "look.group.diagonalUU": ["棋盘 UU", "Diagonal UU", "対角 UU", "棋盤 UU", "대각 UU", "Diagonale UU", "Diagonal UU"],
  "look.group.other": ["其他", "Other", "その他", "其他", "기타", "Autres", "Otros"],
  "look.group.supplement": ["最短解补充", "Extra shortest cases", "最短手順の補足", "最短解補充", "추가 최단 공식", "Cas minimaux ajoutés", "Casos mínimos adicionales"],
} as const satisfies Record<string, readonly [string, string, string, string, string, string, string]>;

export type OneLookMessageKey = keyof typeof messages;

export function oneLookCatalog(locale: Locale): Record<OneLookMessageKey, string> {
  const column = SUPPORTED_LOCALES.findIndex(({ key }) => key === locale);
  return Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[column]])) as Record<OneLookMessageKey, string>;
}
