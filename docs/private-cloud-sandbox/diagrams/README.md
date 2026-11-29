# Architecture diagrams

Open SVG files directly in a browser. DOT sources are included for editing and regenerating using Graphviz (`dot -Tsvg file.dot -o file.svg`). Numbers match the reading order: system context, physical AWS architecture, lifecycle, durable save, private preview, software modules. Arrows describe logical flow, not necessarily direct network routes; the HLD and infrastructure specification govern network boundaries. In deployment diagram, ECS RunTask/StopTask is an AWS control API call, not network access from worker to runtime.
