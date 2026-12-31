FROM python:3.13-alpine
WORKDIR /app
COPY index.html /app/index.html
EXPOSE 8099
CMD ["python", "-m", "http.server", "8099", "--bind", "0.0.0.0"]
