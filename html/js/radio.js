const RADIO_API_URL = 'https://cast.architectural-n.net/api/nowplaying/nerurus_room_rest';
let isRadioPlaying = false;

// 再生状態に合わせてアイコンと aria-label を同期する
function updateRadioPlayButton() {
    const playBtn = document.getElementById('radio-play-btn');
    const playIcon = document.getElementById('radio-play-icon');

    if (playIcon) {
        playIcon.innerHTML = renderIcon(
            isRadioPlaying ? 'radio-stop' : 'radio-play',
            'w-5 h-5 fill-[#fca73f]'
        );
    }
    if (playBtn) {
        const key = isRadioPlaying ? 'radio.stop' : 'radio.play';
        playBtn.setAttribute(
            'aria-label',
            typeof anTr === 'function' ? anTr(key) : (isRadioPlaying ? 'Stop Radio' : 'Play Radio')
        );
    }
}

// ラジオ再生 / 停止切り替え
function toggleRadioPlay() {
    const audio = document.getElementById('radio-audio');

    if (!audio) return;

    if (isRadioPlaying) {
        audio.pause();
        isRadioPlaying = false;
        updateRadioPlayButton();
        stopRadioPolling();
    } else {
        audio.load();
        audio.play().then(() => {
            isRadioPlaying = true;
            updateRadioPlayButton();
            startRadioPolling();
        }).catch(err => {
            console.error('[Radio Playback Error]', err);
        });
    }
}

// 音量コントロール（割合に応じて sprites.svg のシンボルを切替）
function changeRadioVolume(val) {
    const audio = document.getElementById('radio-audio');
    const volumeIcon = document.getElementById('radio-volume-icon');
    const volumeVal = parseFloat(val);

    if (audio) {
        audio.volume = volumeVal;
    }

    if (volumeIcon) {
        if (volumeVal === 0) {
            volumeIcon.innerHTML = renderIcon('volume-low', 'w-6 h-6 fill-slate-900');
        } else if (volumeVal < 0.5) {
            volumeIcon.innerHTML = renderIcon('volume', 'w-6 h-6 fill-slate-900');
        } else {
            volumeIcon.innerHTML = renderIcon('volume-high', 'w-6 h-6 fill-slate-900');
        }
    }
}

// ラジオメタデータ取得
async function updateNowPlaying() {
    try {
        const res = await fetch(RADIO_API_URL);
        if (!res.ok) return;

        const data = await res.json();

        const audio = document.getElementById('radio-audio');
        if (audio && data.station && data.station.listen_url) {
            if (audio.src !== data.station.listen_url) {
                audio.src = data.station.listen_url;
            }
        }

        if (data.now_playing && data.now_playing.song) {
            const song = data.now_playing.song;
            
            document.getElementById('radio-title').innerText = song.title || 'Unknown Title';
            document.getElementById('radio-artist').innerText = song.artist || (typeof anTr === 'function' ? anTr('radio.defaultArtist') : 'ねるるラジオ');

            if (song.art) {
                document.getElementById('radio-art').src = song.art;
            }
        }

        const liveDot = document.getElementById('radio-live-dot');
        const liveText = document.getElementById('radio-live-text');
        
        if (liveText && liveDot) {
            if (data.live && data.live.is_live) {
                liveText.innerText = `LIVE // ${data.live.streamer_name || 'Streamer'}`;
                liveDot.className = 'w-1.5 h-1.5 rounded-full bg-red-500 animate-ping';
            } else {
                liveText.innerText = 'AUTO DJ // ON AIR';
                liveDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400';
            }
        }

    } catch (e) {
        console.warn('[Radio API Fetch Error]', e);
    }
}

// ポーリングの動的制御（再生中のみ10秒置きにAPI取得）
function startRadioPolling() {
    updateNowPlaying();
    if (!radioIntervalId) {
        radioIntervalId = setInterval(updateNowPlaying, 10000);
    }
}

function stopRadioPolling() {
    if (radioIntervalId) {
        clearInterval(radioIntervalId);
        radioIntervalId = null;
    }
}

// 初期アイコン描画設定
document.addEventListener('DOMContentLoaded', () => {
    updateNowPlaying();

    const volumeIcon = document.getElementById('radio-volume-icon');
    const volumeInput = document.getElementById('radio-volume');

    updateRadioPlayButton();
    if (volumeIcon && volumeInput) changeRadioVolume(volumeInput.value);
});


// 言語切替時も現在の再生状態に合ったラベルへ更新する
document.addEventListener('an-langchange', updateRadioPlayButton);
