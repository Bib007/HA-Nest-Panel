FROM python:3.13-alpine
RUN apk add --no-cache tzdata
WORKDIR /app
COPY *.html *.js *.css *.py /app/
EXPOSE 8099 8100
CMD ["python", "/app/server.py"]
