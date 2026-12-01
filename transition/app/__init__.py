from flask import Flask

from app.database import init_db
from app.routes import api, load_structures, pages


def create_app():
    app = Flask(__name__)
    init_db()
    load_structures()
    app.register_blueprint(api)
    app.register_blueprint(pages)
    return app
