
### How to use this in your frontend UI (`myui`):
When your node backend sends `finalUIHtml` back to your frontend via an API route, you display it inside an iframe exactly like this:

```html
<!-- myui front-end code -->
<iframe 
    srcdoc="[INSERT THE finalUIHtml STRING HERE]" 
    style="width: 100%; height: 550px; border: none;"
    sandbox="allow-scripts allow-same-origin">
</iframe>
```