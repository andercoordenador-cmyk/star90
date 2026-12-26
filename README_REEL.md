# STAR 90 – Reel Vertical Generator

Gerador de Reels verticais 9:16 (1080x1920, 30 fps, 30 s) no padrão STAR 90
(Attention → Interest → Desire → Action).

## Arquivos
- `star90_producer.py` – script principal
- `requirements.txt` – dependências
- `QUALITY_RUBRIC.md` – checklist de qualidade
- `ROADMAP.md` – próximos passos

## Requisitos
- Python 3.9+
- FFmpeg no PATH
- `pip install -r requirements.txt`

## Mídias esperadas
- `public/marca-01.png` (logo)
- `assets/licensed_music.mp3` (música licenciada, ~30 s)

## Como gerar
```bash
python star90_producer.py