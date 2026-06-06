// ==================== 1. 設定區 ====================
const URL = "https://teachablemachine.withgoogle.com/models/PCTTkPFGk/";

let model, ctx, maxPredictions;
let videoElement, canvasElement;

// ==================== 2. 狀態機與計數變數 ====================
let appState = "NOT_STARTED"; 
let standingStartTime = null; 
let currentPose = "standing"; 
let squatCount = 0;           

// ==================== 3. 主程式初始化 ====================
async function init() {
    if (appState !== "NOT_STARTED") return;
    
    document.getElementById("start-btn").style.display = "none";
    document.getElementById("status-text").innerText = "🚀 AI 模型載入中...";

    videoElement = document.getElementById("video");
    canvasElement = document.getElementById("canvas");

    try {
        // 1. 喚醒原生鏡頭（當時成功打開的代碼）
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 640, height: 480, facingMode: "user" }, 
            audio: false 
        });
        videoElement.srcObject = stream;
        
        // 2. 載入 AI 模型
        model = await tmPose.load(URL + "model.json", URL + "metadata.json");
        maxPredictions = model.getTotalClasses();

        // 3. 設定畫布物理尺寸
        canvasElement.width = 640;
        canvasElement.height = 480;
        ctx = canvasElement.getContext("2d");

        // 4. 動態生成機率條
        const labelContainer = document.getElementById("label-container");
        labelContainer.innerHTML = "";
        for (let i = 0; i < maxPredictions; i++) {
            labelContainer.appendChild(document.createElement("div"));
        }

        appState = "UNJUSTIFIED"; 

        // 啟動每秒 30 幀預測循環
        videoElement.addEventListener('play', () => {
            window.requestAnimationFrame(loop);
        });

    } catch (err) {
        alert("鏡頭啟動失敗！錯誤碼: " + err);
    }
}

// ==================== 4. 主循環迴圈 ====================
async function loop() {
    if (appState === "FINISHED") return; 

    if (videoElement.readyState === videoElement.HAVE_ENOUGH_DATA) {
        await predict();
    }
    window.requestAnimationFrame(loop);
}

// ==================== 5. AI 核心判斷與深蹲狀態機 ====================
async function predict() {
    const { pose, prediction } = await model.estimatePose(videoElement);
    
    ctx.clearRect(0, 0, 640, 480);
    ctx.drawImage(videoElement, 0, 0, 640, 480);

    if (pose && pose.keypoints) {
        tmPose.drawKeypoints(pose.keypoints, 0.5, ctx);
        tmPose.drawSkeleton(pose.keypoints, 0.5, ctx);
    }

    if (!prediction || prediction.length === 0) return;

    let highestClass = currentPose; 
    let highestProb = 0;
    const labelContainer = document.getElementById("label-container");

    for (let i = 0; i < maxPredictions; i++) {
        const className = prediction[i].className;
        const classProb = prediction[i].probability;

        if (labelContainer && labelContainer.childNodes[i]) {
            labelContainer.childNodes[i].innerHTML = `
                <div class="flex justify-between mb-0.5"><span>${className}</span><span>${(classProb*100).toFixed(0)}%</span></div>
                <div class="w-full bg-gray-700 h-1 rounded-full overflow-hidden"><div class="bg-teal-500 h-1 rounded-full" style="width: ${classProb*100}%"></div></div>
            `;
        }

        if (classProb > highestProb) {
            highestProb = classProb;
            if (classProb > 0.85) highestClass = className;
        }
    }

    currentPose = highestClass;

    const panel = document.getElementById("status-panel");
    const statusText = document.getElementById("status-text");
    const suggestionText = document.getElementById("suggestion-text");
    const stateTag = document.getElementById("current-state");

    stateTag.innerText = `目前狀態: ${appState} (${currentPose})`;

    // ==================== 核心需求邏輯狀態機 ====================
    
    // 【階段 1：未就位 ➔ 尋找側面站立】
    if (appState === "UNJUSTIFIED") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-amber-400";
        statusText.innerText = "❌ 尚未就位";
        suggestionText.innerText = "請移動到畫面中央，並保持【側面站立】姿勢。";

        // 這裡會自動讀取你改好、對齊的名字
        if (currentPose === "側面站立") {
            appState = "LOCKED_1S";
            standingStartTime = Date.now(); 
        }
    }

    // 【階段 2：防誤判鎖 ➔ 側面站立必須連續滿 1 秒】
    else if (appState === "LOCKED_1S") {
        if (currentPose !== "側面站立") {
            appState = "UNJUSTIFIED";
            standingStartTime = null;
        } else {
            const duration = (Date.now() - standingStartTime) / 1000;
            statusText.innerText = `⏱️ 就位鎖定中 (${duration.toFixed(1)}s)`;
            
            if (duration >= 1.0) { 
                appState = "READY_TO_SQUAT";
            }
        }
    }

    // 【階段 3：可以開始蹲 ➔ 等待使用者做出 correct】
    else if (appState === "READY_TO_SQUAT") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-teal-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-emerald-400";
        statusText.innerText = "🧍 請開始下蹲...";
        suggestionText.innerText = "保持核心收緊，屁股慢慢往後坐。";

        if (currentPose === "側面正確深蹲") {
            appState = "SQUATTING"; 
        }
        else if (currentPose === "駝背圓背") {
            panel.className = "w-full md:w-[400px] bg-red-950 border border-red-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px] animate-pulse";
            statusText.className = "text-xl font-bold text-red-500";
            statusText.innerText = "⚠️ 警告：你駝背了！";
            suggestionText.innerText = "請立刻挺胸，背部打直，避免腰椎受傷。";
        }
        else if (currentPose === "過度前傾") {
            panel.className = "w-full md:w-[400px] bg-amber-950 border border-amber-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
            statusText.className = "text-xl font-bold text-amber-500";
            statusText.innerText = "⚠️ 警告：上半身太前傾！";
            suggestionText.innerText = "重心請放回腳底板中央，屁股再往後坐一點。";
        }
    }

    // 【階段 4：下蹲進行中 ➔ 必須回到站立(standing)才計分】
    else if (appState === "SQUATTING") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-emerald-400 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-teal-400";
        statusText.innerText = "🏋️‍♂️ 下蹲完成！請站起...";
        suggestionText.innerText = "非常好，雙腳踩穩地面，發力向上站直。";

        if (currentPose === "側面站立") {
            squatCount++;
            document.getElementById("counter").innerText = squatCount;

            if (squatCount >= 10) {
                appState = "FINISHED";
                statusText.className = "text-3xl font-black text-yellow-400 text-center w-full";
                statusText.innerText = "🎉 挑戰成功！";
                suggestionText.className = "text-center text-white font-bold mt-2";
                suggestionText.innerText = "太厲害了！你已完美完成 10 次標準深蹲訓練！";
                
                if (videoElement.srcObject) {
                    videoElement.srcObject.getTracks().forEach(track => track.stop());
                }
            } else {
                appState = "READY_TO_SQUAT";
            }
        }
    }
}