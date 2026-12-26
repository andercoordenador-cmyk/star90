#!/usr/bin/env python3
# star90_producer.py
# Gerador de reel vertical 9:16 (1080x1920), 30 fps, 30 s, padrão STAR 90.
# Dependências: moviepy==1.0.3, gTTS, pydub, Pillow
# Requer FFmpeg no PATH.

import os
from moviepy.editor import (
    ColorClip, CompositeVideoClip, ImageClip, TextClip,
    AudioFileClip, CompositeAudioClip, concatenate_videoclips,
)
from gtts import gTTS
from pydub import AudioSegment

BG_COLOR = (8, 25, 46)       # #08192e
ACC_COLOR = (237, 189, 112)  # #edbd70
LOGO_PATH = "public/marca-01.png"
MUSIC_PATH = "assets/licensed_music.mp3"
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
]
FONT_SIZE = 68
WIDTH, HEIGHT, FPS, DURATION = 1080, 1920, 30, 30
SAFE = 54

AIDA = [
    ("attention", 0, 3,  "ATENÇÃO: descubra o poder do STAR 90!"),
    ("interest",  3, 10, "INTERESSE: transforme ideias em resultados reais."),
    ("desire",   10, 22, "DESEJO: imagine seu público crescendo 2x em menos de um mês."),
    ("action",   22, 30, "AÇÃO: clique agora e comece sua jornada STAR 90."),
]


def find_font():
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            return p
    return None


def make_text_clip(text):
    kwargs = dict(
        text=text, fontsize=FONT_SIZE, color="white",
        stroke_color="black", stroke_width=2,
        size=(WIDTH - 2 * SAFE, None), method="caption",
    )
    font = find_font()
    if font:
        kwargs["font"] = font
    clip = TextClip(**kwargs)
    return clip.set_position(("center", "center"))


def build_phase_clip(start, end, text):
    dur = end - start
    bg = ColorClip(size=(WIDTH, HEIGHT), color=BG_COLOR, duration=dur)
    txt = make_text_clip(text).set_duration(dur)
    bar = ColorClip(size=(WIDTH, 12), color=ACC_COLOR, duration=dur).set_position(("center", HEIGHT - SAFE - 40))
    return CompositeVideoClip([bg, bar, txt], size=(WIDTH, HEIGHT)).set_duration(dur)


def generate_voice(text, path):
    tts = gTTS(text=text, lang="pt-br")
    mp3 = path.replace(".wav", ".mp3")
    tts.save(mp3)
    audio = AudioSegment.from_file(mp3).set_frame_rate(44100).set_channels(2)
    audio.export(path, format="wav")
    return path


def build_voice_track(phases, out="voice_full.wav"):
    parts = []
    for i, (_, start, end, text) in enumerate(phases):
        seg = generate_voice(text, f"voice_{i}.wav")
        parts.append((end - start, seg))
    full = AudioSegment.silent(duration=0)
    for dur_s, seg_path in parts:
        seg = AudioSegment.from_wav(seg_path)
        target_ms = dur_s * 1000
        if len(seg) > target_ms:
            seg = seg[:target_ms]
        else:
            seg = seg + AudioSegment.silent(duration=target_ms - len(seg))
        full += seg
    full = full[: DURATION * 1000]
    full.export(out, format="wav")
    return out


def produce_reel(output_path="output/star90_reel.mp4"):
    clips = [build_phase_clip(s, e, t) for _, s, e, t in AIDA]
    video = concatenate_videoclips(clips, method="compose").set_fps(FPS)
    video = video.resize(newsize=(WIDTH, HEIGHT))

    overlays = [video]

    if os.path.exists(LOGO_PATH):
        logo = ImageClip(LOGO_PATH).resize(width=200).set_duration(DURATION)
        logo = logo.set_position((WIDTH - 200 - SAFE, SAFE))
        overlays.append(logo)

    final_video = CompositeVideoClip(overlays, size=(WIDTH, HEIGHT)).set_duration(DURATION)

    voice_wav = build_voice_track(AIDA)
    voice_clip = AudioFileClip(voice_wav).set_duration(DURATION)
    audio_layers = [voice_clip]

    if os.path.exists(MUSIC_PATH):
        music = AudioFileClip(MUSIC_PATH).set_duration(DURATION).volumex(0.20)
        audio_layers.append(music)

    final_video = final_video.set_audio(CompositeAudioClip(audio_layers).set_duration(DURATION))

    os.makedirs("output", exist_ok=True)
    final_video.write_videofile(
        output_path, fps=FPS, codec="libx264", audio_codec="aac",
        threads=4, preset="fast",
    )
    print(f"Reel gerado: {output_path}")


if __name__ == "__main__":
    produce_reel()