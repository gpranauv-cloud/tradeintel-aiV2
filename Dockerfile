FROM node:22-alpine AS chart_assets
WORKDIR /vendor
RUN mkdir -p /out && (npm pack lightweight-charts@5.0.8 --fetch-retries=1 --fetch-timeout=20000 --silent && tar -xzf lightweight-charts-5.0.8.tgz && cp package/dist/lightweight-charts.standalone.production.js /out/lightweight-charts.js && cp package/LICENSE /out/LIGHTWEIGHT-LICENSE && (cp package/NOTICE /out/LIGHTWEIGHT-NOTICE || printf 'TradingView Lightweight Charts™\nCopyright (c) 2025 TradingView, Inc. https://www.tradingview.com/\n' > /out/LIGHTWEIGHT-NOTICE)) || (rm -f /out/*; echo 'Chart library unavailable; native chart fallback enabled')
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py intraday.py paper_ticket.py exploration.py precision.py validation.py strategies.py realtime.py arm.py finnhub_provider.py visual.py simulator.py live_stream.py live_candles.py data_engine.py charting.py pro-chart.js native-chart.js index.html ./
COPY ui/ ./ui/
COPY --from=chart_assets /out/ ./
RUN mkdir /data
ENV DB_PATH=/data/tradeintel.db
EXPOSE 8000
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000"]
