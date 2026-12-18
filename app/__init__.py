from pathlib import Path

from flask import Flask, url_for

from app.database import init_db
from app.routes import api, load_structures, pages


def create_app():
    app = Flask(__name__)

    @app.context_processor
    def inject_asset_url():
        def asset_url(filename):
            modified = Path(app.static_folder, filename).stat().st_mtime_ns
            return url_for("static", filename=filename, v=modified)

        return {"asset_url": asset_url}

    init_db()
    load_structures()
    app.register_blueprint(api)
    app.register_blueprint(pages)
    return app
