# Running ChatApp with Docker Desktop

Docker packages your app in a lightweight container — everything it needs
to run is bundled together, so it works the same way on your laptop, your
friend's laptop, or a cloud server later. No "it works on my machine" 
headaches.

## Step 1: Install Docker Desktop

Download Docker Desktop for your OS:
- **Windows:** https://www.docker.com/products/docker-desktop (Windows 10/11 Pro or Home with WSL2)
- **Mac:** https://www.docker.com/products/docker-desktop (Intel or Apple Silicon)
- **Linux:** Install Docker Engine via your package manager (apt, yum, pacman, etc.)

Run the installer, follow the prompts, and restart your computer when prompted.

After installation, open a terminal and verify:
```
docker --version
docker run hello-world
```

The second command should print "Hello from Docker!" — if it does, you're good.

## Step 2: Run ChatApp

Unzip the ChatApp folder anywhere on your laptop. Open a terminal **inside
the `chatapp` folder** and run:

```
docker-compose up
```

The first time, this takes a minute or two — Docker builds the image, 
installs Node.js and your dependencies, and then starts the server. You'll 
see log output ending with something like:

```
chatapp-chatapp-1  | Server running at http://localhost:3000
```

That's it. Open **http://localhost:3000** in your browser.

## Step 3: Stop it

Press **Ctrl+C** in the terminal to stop the container.

To clean up completely (remove the container but keep your data and uploads):
```
docker-compose down
```

## Testing with two accounts

1. Open http://localhost:3000
2. Register "alice" with password "password123"
3. Open http://localhost:3000 in an Incognito/Private window
4. Register "bob" with password "password123"
5. In Alice's window: "New chat" → select "bob" → message him
6. In Bob's window: messages appear in real-time
7. Both can post photos, follow each other, like, comment

## What Docker is doing

```
docker-compose up

  ↓ reads docker-compose.yml
  
  ↓ sees "build: ." — builds a Docker image from the Dockerfile
    - starts with Node.js 20
    - copies your app files
    - runs "npm install"
  
  ↓ runs a container from that image
    - mounts your local ./data.json and ./uploads folders
      so you keep data/photos even if the container restarts
    - opens port 3000 on your computer
    - runs "npm start"
  
  ↓ the app is running inside the container
    and you access it through http://localhost:3000
```

## Useful commands

**See running containers:**
```
docker ps
```

**Restart (if things break):**
```
docker-compose restart
```

**See logs (helpful for debugging):**
```
docker-compose logs -f
```

**Remove everything (your data.json and photos stay, the container is deleted):**
```
docker-compose down
```

**Remove everything including images (nuke it from orbit):**
```
docker-compose down -v --rmi all
```

## Common issues

**"docker: command not found"** → Docker Desktop didn't install correctly. 
Reinstall and restart your computer.

**"port 3000 is already in use"** → Something else is running on port 3000. 
Either stop that thing, or change the port in docker-compose.yml from 
`"3000:3000"` to `"3001:3000"` and access http://localhost:3001 instead.

**"Cannot connect to localhost:3000"** → The container might not be running. 
Check with `docker ps`. If nothing shows, run `docker-compose up` again.

## Why Docker for your startup

- **Others can run your code** — send them the zip, they run 
  `docker-compose up`, it just works. No "install Node.js first" friction.
- **Deploy to the cloud later** — every cloud platform (AWS, Google Cloud, 
  Heroku, DigitalOcean) runs Docker natively. Your laptop version is the 
  exact same version that runs in production.
- **Consistency** — "works on my machine" becomes "works everywhere."
- **Isolation** — the container can't mess with your system.

For now it's one container (the Node.js server). Later you might add a 
real PostgreSQL database in its own container, or Redis for caching — 
docker-compose handles multiple containers talking to each other.
