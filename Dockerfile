# Build on Node.js 20 (LTS, stable for this era)
FROM node:20-alpine

# Set working directory inside the container
WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies
RUN npm install

# Copy the entire app
COPY . .

# Create directories that might be needed at runtime
RUN mkdir -p uploads

# Expose the port the server listens on
EXPOSE 3000

# Start the server
CMD ["npm", "start"]
