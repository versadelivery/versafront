"""A imagem de teste não tem a biblioteca Tk; os testes não abrem janela."""
import sys
from unittest import mock

try:
    import tkinter  # noqa: F401
except ImportError:
    sys.modules["tkinter"] = mock.MagicMock()
