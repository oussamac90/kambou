.PHONY: assets server server-up android ios landing landing-serve all clean

## Regenerate every logo/icon from brand/brand.json + the original logo (needs Node + Playwright)
assets:
	node tools/build-assets.mjs

## Render the Nextcloud web theme + hook into dist/server
server:
	python3 tools/kambou.py server

## Start a branded Nextcloud with Docker (copy server/.env.example to server/.env first)
server-up: server
	docker compose -f server/docker-compose.yml --env-file server/.env up -d

## Build the Android app from the upstream release pinned in brand.json
android:
	android/build.sh

## Prepare the branded Xcode project from the upstream release pinned in brand.json
ios:
	ios/prepare.sh

## Build the landing site into dist/landing
landing:
	python3 tools/kambou.py landing

landing-serve: landing
	cd dist/landing && python3 -m http.server 8000

all: server landing

clean:
	rm -rf dist build
