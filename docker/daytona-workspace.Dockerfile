FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv curl \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/jupyter \
    && /opt/jupyter/bin/pip install --no-cache-dir 'jupyterlab>=4.4,<5'
ENV PATH="/opt/jupyter/bin:${PATH}"
USER node
WORKDIR /home/node
