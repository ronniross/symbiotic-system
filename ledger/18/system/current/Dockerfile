# 1. Use the official Nvidia CUDA "Devel" image. 
# "Devel" includes the C++ compilers needed to build the GPU bindings.
FROM nvidia/cuda:12.2.2-devel-ubuntu22.04

# Prevent installation prompts from freezing the build
ENV DEBIAN_FRONTEND=noninteractive

# 2. Install Python, Build Tools, Git, CMake, and standard C/Math libraries
RUN apt-get update && apt-get install -y \
    curl \
    python3 \
    build-essential \
    git \
    cmake \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# 3. Install Node.js v20 (LTS)
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs

# 4. Set the working directory inside the container
WORKDIR /app

# 5. Copy package files first
COPY package*.json ./

# 6. Force node-llama-cpp to use CUDA
ENV NODE_LLAMA_CPP_GPU=cuda

# 7. Create a symlink for the CUDA dummy driver (stub) and run npm install using it
# This tricks the post-install script into thinking a GPU is present during the build phase
RUN ln -sf /usr/local/cuda/lib64/stubs/libcuda.so /usr/local/cuda/lib64/stubs/libcuda.so.1
RUN LD_LIBRARY_PATH=/usr/local/cuda/lib64/stubs:$LD_LIBRARY_PATH npm install

# 8. Copy the rest of your application files
COPY . .

# 9. Expose your web server port
EXPOSE 3000

# 10. Start the node server
CMD ["npm", "start"]