# puv-fare-tracker
PUV Fare Tracker

## Run with Docker Compose

Build and start the app on port 4000, using the current Linux user's IDs so the
container can access the host database file:

```sh
APP_UID=$(id -u) APP_GID=$(id -g) docker compose up -d --build
```

Open `http://localhost:4000`. The app uses `instance/puv_fare_tracker.db`, the
same database targeted by `reset_santa_maria_data.py`, so reset data is shared
between the host script and the container. To follow logs or stop the app:

```sh
docker compose logs -f
docker compose down
```

On an Azure VM, allow inbound TCP port 4000 in the VM's Network Security Group
and any host firewall, then visit `http://<vm-public-ip>:4000`. The app uses
plain HTTP, so put it behind HTTPS before sending sensitive information.
