FROM python:3.13-alpine
WORKDIR /app
COPY index.html setup.html setup.js server.py /app/
EXPOSE 8099
CMD ["python", "/app/server.py"]
